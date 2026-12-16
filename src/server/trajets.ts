/**
 * Trajets : le lieu d'un moment, le temps pour y aller depuis le domicile, et le rappel « partez
 * maintenant ». Calcul par OpenRouteService (clé ORS_API_KEY dans le .env ; sans elle, rien n'est
 * calculé et rien ne casse). Seuls le domicile et les lieux des moments lui sont envoyés.
 */
import { q } from "./db";
import { envoyer, pushActif } from "./push";
import { heureFr, jourCle } from "@/lib/temps";

export const TRANSPORTS = { voiture: "driving-car", velo: "cycling-regular", pied: "foot-walking" } as const;
export type Transport = keyof typeof TRANSPORTS;
export const estTransport = (v: unknown): v is Transport => typeof v === "string" && v in TRANSPORTS;
/** Les minutes gardées en plus du trajet pour se garer, trouver l'entrée. */
export const MARGE_MIN = 5;
// api.openrouteservice.org répond 410 depuis fin 2026 : le service vit chez HeiGIT (vérifié le 02/12/2026).
const BASE = "https://api.heigit.org";
const cle = () => process.env.ORS_API_KEY || null;
export const trajetsActifs = () => !!cle();

export interface Point { lat: number; lon: number; label?: string }

async function appel<T>(url: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(url, { ...init, headers: { Authorization: cle()!, Accept: "application/json", ...(init.headers ?? {}) }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw Object.assign(new Error(`ORS ${r.status}`), { statusCode: r.status });
  return (await r.json()) as T;
}

/** Une adresse ou un lieu (« Stade de la Beaujoire, Nantes »), cherché près du domicile s'il est connu. */
export async function geocoder(texte: string, pres?: Point | null): Promise<Point | null> {
  if (!cle() || !texte.trim()) return null;
  const p = new URLSearchParams({ text: texte.slice(0, 200), size: "1", lang: "fr" });
  if (pres) { p.set("focus.point.lat", String(pres.lat)); p.set("focus.point.lon", String(pres.lon)); }
  const r = await appel<{ features?: { geometry: { coordinates: [number, number] }; properties: { label?: string } }[] }>(`${BASE}/pelias/v1/search?${p}`);
  const f = r.features?.[0];
  return f ? { lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], label: f.properties.label } : null;
}

/** Le temps de trajet en minutes (arrondi au-dessus), ou null si aucun itinéraire. */
export async function dureeTrajet(depart: Point, arrivee: Point, mode: Transport): Promise<number | null> {
  if (!cle()) return null;
  const r = await appel<{ routes?: { summary?: { duration?: number } }[] }>(`${BASE}/openrouteservice/v2/directions/${TRANSPORTS[mode]}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ coordinates: [[depart.lon, depart.lat], [arrivee.lon, arrivee.lat]] }),
  });
  const s = r.routes?.[0]?.summary?.duration;
  return typeof s === "number" ? Math.max(1, Math.ceil(s / 60)) : null;
}

/** Un lieu changé, ou un domicile changé : les trajets concernés sont à recalculer (et leur rappel à renvoyer). */
export const SQL_RAZ_TRAJET = "trajet_min = NULL, trajet_calcule = NULL, depart_envoye = NULL";

/**
 * Calcule les trajets en attente : les moments des 14 prochains jours qui ont un lieu, pour une personne
 * qui a donné son domicile. Le calcul est marqué même raté (adresse introuvable) : il n'est pas retenté
 * en boucle ; changer le lieu ou le domicile le relance. u : une seule personne (juste après un ajout).
 */
export async function calculerTrajets(u: string | null = null, max = 10): Promise<number> {
  if (!cle()) return 0;
  const a = await q<{ id: string; lieu: string; lieu_lat: number | null; lieu_lon: number | null; dlat: number; dlon: number; transport: string }>(
    `SELECT e.id, e.lieu, e.lieu_lat, e.lieu_lon, u.domicile_lat AS dlat, u.domicile_lon AS dlon, u.transport
       FROM evenements e JOIN utilisateurs u ON u.id = e.utilisateur
      WHERE e.lieu IS NOT NULL AND e.trajet_calcule IS NULL AND u.domicile_lat IS NOT NULL
        AND e.debut > now() AND e.debut < now() + interval '14 days' AND ($1::uuid IS NULL OR e.utilisateur = $1)
      ORDER BY e.debut LIMIT $2`, [u, max]);
  let n = 0;
  for (const e of a) {
    const domicile = { lat: e.dlat, lon: e.dlon };
    try {
      const lieu = e.lieu_lat !== null && e.lieu_lon !== null ? { lat: e.lieu_lat, lon: e.lieu_lon } : await geocoder(e.lieu, domicile);
      const min = lieu ? await dureeTrajet(domicile, lieu, estTransport(e.transport) ? e.transport : "voiture") : null;
      await q("UPDATE evenements SET lieu_lat = $2, lieu_lon = $3, trajet_min = $4, trajet_calcule = now() WHERE id = $1 AND lieu = $5",
        [e.id, lieu?.lat ?? null, lieu?.lon ?? null, min, e.lieu]);
      if (min !== null) n++;
    } catch (x) {
      const code = (x as { statusCode?: number }).statusCode;
      // Quota, clé refusée, service fermé ou en panne : on s'arrête SANS marquer, le prochain passage
      // reprendra une fois réparé (#21). Un 404 (aucun itinéraire) est propre au lieu : marqué.
      if (code === 429 || [401, 403, 410].includes(code ?? 0) || (code ?? 500) >= 500) { console.error("[trajets] service indisponible :", code ?? (x as Error).message); break; }
      await q("UPDATE evenements SET trajet_calcule = now() WHERE id = $1", [e.id]);
    }
  }
  return n;
}

/**
 * « Partez maintenant » : pour un moment avec un trajet connu, à l'heure de départ (début moins le
 * trajet moins MARGE_MIN). Envoyé une fois (marqué AVANT l'envoi), et pas plus de 10 minutes en retard :
 * un rappel de départ qui arrive trop tard ne sert plus. Il remplace le rappel « dans 15 min ».
 */
export async function envoyerDeparts(maintenant = new Date()): Promise<number> {
  if (!pushActif()) return 0;
  const ev = await q<{ id: string; utilisateur: string; titre: string; debut: Date; trajet_min: number; lieu: string }>(
    `UPDATE evenements e SET depart_envoye = now()
      WHERE e.depart_envoye IS NULL AND NOT e.fait AND e.trajet_min IS NOT NULL AND e.debut > $1
        AND e.debut - make_interval(mins => e.trajet_min + ${MARGE_MIN}) <= $1
        AND e.debut - make_interval(mins => e.trajet_min + ${MARGE_MIN}) > $1::timestamptz - interval '10 minutes'
        AND EXISTS (SELECT 1 FROM abonnements_push p WHERE p.utilisateur = e.utilisateur)
      RETURNING e.id, e.utilisateur, e.titre, e.debut, e.trajet_min, e.lieu`, [maintenant]);
  for (const e of ev) {
    const d = new Date(e.debut);
    await envoyer(e.utilisateur, { title: "Partez maintenant", body: `${e.titre} à ${heureFr(d)} : ${e.trajet_min} min de trajet.`, url: `/app/jour?d=${jourCle(d)}`, tag: `depart-${e.id}` });
  }
  return ev.length;
}
