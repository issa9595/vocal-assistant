import { erreur, estUuid, ok, protege } from "@/server/http";
import { oublierFiche } from "@/server/memoire";

/** Oublier une fiche, avec ce qui la cite (messages, anciennes versions). */
export const DELETE = protege(async (_req, u, ctx) => {
  const { id } = await ctx.params;
  if (!estUuid(id)) return erreur("Fiche introuvable.", 404);
  const n = await oublierFiche(u.id, id);
  if (!n) return erreur("Cette information n'existe plus : elle a peut-être déjà été oubliée.", 404);
  return ok({ ok: true });
});
