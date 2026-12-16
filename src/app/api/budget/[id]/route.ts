import { erreur, estUuid, ok, protege } from "@/server/http";
import { retirerDepense } from "@/server/budget";

/** Retirer une dépense (notée par erreur, ou mal comprise par Lumia). */
export const DELETE = protege(async (_req, u, ctx) => {
  const { id } = await ctx.params;
  if (!estUuid(id) || !(await retirerDepense(u.id, id))) return erreur("Cette dépense n'existe plus.", 404);
  return ok({ ok: true });
});
