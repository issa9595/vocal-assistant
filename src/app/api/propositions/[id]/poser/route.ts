import { erreur, estUuid, ok, protege } from "@/server/http";
import { Conflit, lire, poser } from "@/server/propositions";
import { q } from "@/server/db";

export const POST = protege(async (_req, u, ctx) => {
  const { id } = await ctx.params;
  const p = estUuid(id) ? await lire(u.id, id) : null;
  if (!p) return erreur("Proposition introuvable.", 404);
  if (p.statut !== "proposee") return erreur("Cette proposition est déjà traitée.", 409);
  try { await poser(u.id, p); } catch (e) {
    if (!(e instanceof Conflit)) throw e;
    // Impossible à jamais (moment disparu) : la proposition est écartée, l'accueil ne la propose plus.
    if (e.definitif) await q("UPDATE propositions SET statut = 'abandonnee' WHERE id = $1 AND utilisateur = $2 AND statut = 'proposee'", [p.id, u.id]);
    return erreur(e.message, 409);
  }
  return ok({ ok: true });
});
