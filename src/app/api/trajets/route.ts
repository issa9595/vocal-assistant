import { erreur, limite, lireJson, ok, protege } from "@/server/http";
import { q } from "@/server/db";
import { calculerTrajets, estTransport, geocoder, SQL_RAZ_TRAJET, trajetsActifs } from "@/server/trajets";

/** Le domicile et le moyen de transport, et si le calcul des trajets est en service. */
export const GET = protege(async (_req, u) => {
  const [r] = await q<{ domicile: string | null; transport: string; trouve: string | null }>("SELECT domicile, transport, domicile_trouve AS trouve FROM utilisateurs WHERE id = $1", [u.id]);
  return ok({ actif: trajetsActifs(), domicile: r?.domicile ?? "", transport: r?.transport ?? "voiture", trouve: r?.trouve ?? null });
});

/** Enregistre le domicile (cherché sur la carte) et le moyen de transport ; les trajets à venir sont recalculés. */
export const PUT = protege(async (req, u) => {
  const trop = limite(`domicile:${u.id}`, 10, 10 * 60_000); if (trop) return trop;
  const c = await lireJson<{ domicile?: unknown; transport?: unknown }>(req);
  const domicile = (typeof c?.domicile === "string" ? c.domicile : "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!estTransport(c?.transport)) return erreur("Choisissez un moyen de transport.");
  let point: { lat: number; lon: number; label?: string } | null = null;
  if (domicile) {
    if (!trajetsActifs()) return erreur("Le calcul des trajets n'est pas encore en service.", 503);
    try { point = await geocoder(domicile); } catch { return erreur("Le service de cartes ne répond pas. Réessayez dans un instant.", 503); }
    if (!point) return erreur("Je ne trouve pas cette adresse. Ajoutez la ville ou le code postal.");
  }
  await q(`UPDATE utilisateurs SET domicile = $2, domicile_lat = $3, domicile_lon = $4, transport = $5, domicile_trouve = $6 WHERE id = $1`,
    [u.id, domicile || null, point?.lat ?? null, point?.lon ?? null, c.transport, point ? (point.label ?? domicile) : null]);
  // Départ ou moyen de transport changé : tous les trajets à venir sont refaits.
  await q(`UPDATE evenements SET ${SQL_RAZ_TRAJET} WHERE utilisateur = $1 AND debut > now()`, [u.id]);
  if (point) calculerTrajets(u.id, 10).catch((e) => console.error("[trajets]", (e as Error).message));
  return ok({ domicile, trouve: point?.label ?? null });
});
