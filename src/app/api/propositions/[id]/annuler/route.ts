import { erreur, estUuid, ok, protege } from "@/server/http";
import { annuler, Conflit, lire } from "@/server/propositions";

/** Revenir exactement à l'agenda d'avant. */
export const POST = protege(async (_req, u, ctx) => {
  const { id } = await ctx.params;
  const p = estUuid(id) ? await lire(u.id, id) : null;
  if (!p) return erreur("Proposition introuvable.", 404);
  if (p.statut !== "posee") return erreur("Il n'y a rien à annuler.", 409);
  try { await annuler(u.id, p); } catch (e) { if (e instanceof Conflit) return erreur(e.message, 409); throw e; }
  return ok({ ok: true });
});
