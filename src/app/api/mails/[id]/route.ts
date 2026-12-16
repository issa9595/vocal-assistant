import { erreur, estUuid, ok, protege } from "@/server/http";
import { retirerBoite } from "@/server/mails";

/** « Déconnecter » : la boîte, son mot de passe chiffré et ses extraits sont effacés. */
export const DELETE = protege(async (_req, u, ctx) => {
  const { id } = await ctx.params;
  if (!estUuid(id) || !(await retirerBoite(u.id, id))) return erreur("Cette boîte n'est plus branchée.", 404);
  return ok({ ok: true });
});
