import { erreur, estUuid, lireJson, ok, protege } from "@/server/http";
import { q } from "@/server/db";
import { alerteActuelle, corrigerEtape, lire, perimee, refusEtape, type ContenuPlan, type Proposition } from "@/server/propositions";
import { depuisMural } from "@/lib/temps";

/**
 * Ce que la page de proposition affiche : la proposition, son alerte RECALCULÉE (celle du moment de la
 * proposition a pu devenir fausse, ou une étape corrigée tomber sur un rendez-vous), et la réponse de
 * Lumia qui l'accompagnait (question de mémoire, étapes non placées), sans l'ancienne alerte.
 */
async function vue(u: string, p: Proposition) {
  const [m] = await q<{ texte: string }>("SELECT texte FROM messages WHERE utilisateur = $1 AND proposition = $2 AND auteur = 'lumia' ORDER BY cree DESC LIMIT 1", [u, p.id]);
  // Une proposition dont le moment est passé le dit d'abord (sinon elle se poserait dans le passé sans un mot).
  const alerte = p.statut === "proposee" ? (perimee(p)?.message ?? await alerteActuelle(u, p)) : undefined;
  const ancienne = (p.contenu as { alerte?: string }).alerte;
  const message = m?.texte && ancienne ? m.texte.replace(ancienne, "").trim() : m?.texte ?? null;
  return { ...p, contenu: { ...p.contenu, alerte }, message };
}

export const GET = protege(async (_req, u, ctx) => {
  const { id } = await ctx.params;
  const p = estUuid(id) ? await lire(u.id, id) : null;
  if (!p) return erreur("Proposition introuvable.", 404);
  return ok(await vue(u.id, p));
});

/** Corriger l'heure d'une étape avant de poser le plan. */
export const PATCH = protege(async (req, u, ctx) => {
  const { id } = await ctx.params;
  const p = estUuid(id) ? await lire(u.id, id) : null;
  if (!p || p.genre !== "plan" || p.statut !== "proposee") return erreur("Ce plan ne se modifie plus.", 409);
  const c = await lireJson<{ index?: number; debut?: string }>(req);
  const debut = depuisMural(c?.debut ?? "");
  if (!debut) return erreur("Indiquez une heure, par exemple 14:30.");
  const nouveau = corrigerEtape(p.contenu as ContenuPlan, Number(c?.index), debut);
  if (!nouveau) return erreur(refusEtape(p.contenu as ContenuPlan, Number(c?.index), debut) ?? "Cette heure ne tient pas.");
  const r = await q("UPDATE propositions SET contenu = $1 WHERE id = $2 AND utilisateur = $3 AND statut = 'proposee' RETURNING id", [JSON.stringify(nouveau), id, u.id]);
  if (!r.length) return erreur("Ce plan ne se modifie plus.", 409);
  return ok(await vue(u.id, { ...p, contenu: nouveau }));
});
