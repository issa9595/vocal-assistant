/**
 * Notifications sur le téléphone (Web Push). Les clés VAPID viennent du .env (VAPID_PUBLIC_KEY,
 * VAPID_PRIVATE_KEY) : sans elles, tout est désactivé sans erreur. Le contenu est chiffré pour
 * l'appareil : le service de notification (Apple, Google, Mozilla) ne peut pas le lire.
 */
import webpush from "web-push";
import { q } from "./db";
import { heureFr, jourCle } from "@/lib/temps";
import { URL_PUBLIQUE } from "@/lib/site";

let pret = false;
export function pushActif(): boolean {
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  if (!pret) { webpush.setVapidDetails(URL_PUBLIQUE, pub, priv); pret = true; }
  return true;
}
export const clePublique = () => process.env.VAPID_PUBLIC_KEY ?? null;

export interface Abonnement { endpoint: string; keys: { p256dh: string; auth: string } }
/**
 * Les services de notification des navigateurs (Google, Apple, Mozilla, Microsoft). Toute autre adresse
 * est refusée : sinon un membre pourrait faire appeler par le serveur une adresse de son choix (SSRF).
 */
const SERVICES_PUSH = /^https:\/\/(fcm\.googleapis\.com|[\w.-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[\w.-]+\.notify\.windows\.com)\/[^\s]{1,800}$/;
/** Un abonnement valide : l'adresse d'un service de notification connu et ses deux clés, de taille raisonnable. */
export function abonnementValide(a: unknown): a is Abonnement {
  const x = a as Abonnement;
  return !!x && typeof x.endpoint === "string" && SERVICES_PUSH.test(x.endpoint)
    && typeof x.keys?.p256dh === "string" && x.keys.p256dh.length < 200 && typeof x.keys?.auth === "string" && x.keys.auth.length < 100;
}

export async function abonner(u: string, a: Abonnement): Promise<void> {
  // Un même appareil repris par un autre compte (déconnexion, autre personne) change de propriétaire.
  await q(`INSERT INTO abonnements_push (endpoint, utilisateur, p256dh, auth) VALUES ($1,$2,$3,$4)
           ON CONFLICT (endpoint) DO UPDATE SET utilisateur = $2, p256dh = $3, auth = $4, cree = now()`, [a.endpoint, u, a.keys.p256dh, a.keys.auth]);
}
export async function desabonner(u: string, endpoint: string): Promise<void> {
  await q("DELETE FROM abonnements_push WHERE utilisateur = $1 AND endpoint = $2", [u, endpoint]);
}
export async function nombreAppareils(u: string): Promise<number> {
  return (await q<{ n: number }>("SELECT count(*)::int AS n FROM abonnements_push WHERE utilisateur = $1", [u]))[0].n;
}

export interface Message { title: string; body: string; url: string; tag?: string }
/** Envoie à tous les appareils de la personne ; un appareil disparu (404, 410) est oublié. Renvoie le nombre de réussites. */
export async function envoyer(u: string, m: Message): Promise<number> {
  if (!pushActif()) return 0;
  const abos = await q<{ endpoint: string; p256dh: string; auth: string }>("SELECT endpoint, p256dh, auth FROM abonnements_push WHERE utilisateur = $1", [u]);
  let ok = 0;
  for (const a of abos) {
    try {
      await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, JSON.stringify(m), { TTL: 15 * 60 });
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await q("DELETE FROM abonnements_push WHERE endpoint = $1", [a.endpoint]);
      else console.error("[push] envoi raté :", code ?? (e as Error).message);
    }
  }
  return ok;
}

export const AVANCE_MIN = 15;
/**
 * Les rappels « dans 15 min » : les moments pas encore commencés qui commencent dans 15 minutes ou moins
 * (appelé chaque minute), pas faits, sans trajet connu, pour une personne qui a au moins un appareil.
 * Toute la fenêtre est regardée à chaque passage : une minute sautée (mise en ligne, redémarrage) ne
 * perd aucun rappel, qui part alors un peu plus tard. Marqué AVANT l'envoi : jamais deux fois.
 */
export async function envoyerRappels(maintenant = new Date()): Promise<number> {
  if (!pushActif()) return 0;
  const a = maintenant, b = new Date(maintenant.getTime() + AVANCE_MIN * 60_000);
  const ev = await q<{ id: string; utilisateur: string; titre: string; debut: Date }>(
    `UPDATE evenements e SET rappel_envoye = now()
      WHERE e.rappel_envoye IS NULL AND NOT e.fait AND e.debut > $1 AND e.debut <= $2
        -- Un moment avec un trajet a son rappel « partez maintenant » (trajets.ts), plus utile : il n'est
        -- écarté d'ici que si ce rappel est parti, ou peut encore partir (départ dépassé de 10 min au plus).
        -- Départ dépassé de plus (moment ajouté tard, mise en ligne) : il garde au moins « Dans 15 min » (#20).
        AND e.depart_envoye IS NULL
        AND (e.trajet_min IS NULL OR e.debut - make_interval(mins => e.trajet_min + 5) <= $1::timestamptz - interval '10 minutes')
        AND EXISTS (SELECT 1 FROM abonnements_push p WHERE p.utilisateur = e.utilisateur)
      RETURNING e.id, e.utilisateur, e.titre, e.debut`, [a, b]);
  for (const e of ev) await envoyer(e.utilisateur, { title: `Dans ${Math.max(1, Math.ceil((new Date(e.debut).getTime() - maintenant.getTime()) / 60_000))} min`, body: `${e.titre}, à ${heureFr(new Date(e.debut))}`, url: `/app/jour?d=${jourCle(new Date(e.debut))}`, tag: e.id });
  return ev.length;
}
