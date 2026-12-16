import { erreur, estUuid, lireJson, ok, protege } from "@/server/http";
import { cocher, retirer } from "@/server/courses";

/** Cocher ou décocher un article. */
export const PATCH = protege(async (req, u, ctx) => {
  const { id } = await ctx.params;
  const c = await lireJson<{ coche?: unknown }>(req);
  if (!estUuid(id) || typeof c?.coche !== "boolean") return erreur("Article introuvable.", 404);
  if (!(await cocher(u.id, id, c.coche))) return erreur("Cet article n'est plus sur la liste.", 404);
  return ok({ ok: true });
});

/** Retirer un article de la liste. */
export const DELETE = protege(async (_req, u, ctx) => {
  const { id } = await ctx.params;
  if (!estUuid(id) || !(await retirer(u.id, id))) return erreur("Cet article n'est plus sur la liste.", 404);
  return ok({ ok: true });
});
