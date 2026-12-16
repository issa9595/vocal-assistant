import { erreur, limite, ok, protege } from "@/server/http";
import { q } from "@/server/db";
import { lireBoite } from "@/server/mails";
import { synthetiser } from "@/server/synthese";
import { jourCle } from "@/lib/temps";

/** La synthèse des 7 derniers jours, tout de suite (2 par jour au plus : le quota de Gemini est commun). */
export const POST = protege(async (_req, u) => {
  const trop = limite(`synthese:${u.id}`, 2, 60_000); if (trop) return trop;
  const [{ n }] = await q<{ n: number }>("SELECT count(*)::int AS n FROM syntheses WHERE utilisateur = $1 AND cree > now() - interval '24 hours' AND nb_mails > 0", [u.id]);
  if (n >= 2) return erreur("Deux synthèses par jour au plus. La prochaine arrive lundi matin, ou demain.", 429);
  // Les boîtes pas lues depuis 5 minutes sont relues d'abord (une à la fois).
  const boites = await q<{ id: string }>("SELECT id FROM connexions WHERE utilisateur = $1 AND source = 'mail' AND (derniere_lecture IS NULL OR derniere_lecture < now() - interval '5 minutes')", [u.id]);
  for (const b of boites.slice(0, 3)) await lireBoite(b.id);
  const fin = new Date(), debut = new Date(fin.getTime() - 7 * 86_400_000);
  try {
    const s = await synthetiser(u.id, debut, fin, jourCle(fin));
    if (!s) return erreur("Aucun mail reçu ces 7 derniers jours dans vos boîtes branchées.", 404);
    return ok({ ok: true });
  } catch (e) {
    console.error("[synthese]", (e as Error).message);
    return erreur("Lumia n'a pas pu faire la synthèse pour le moment. Réessayez dans un instant.", 503);
  }
});
