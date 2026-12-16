import { erreur, lireJson, ok, protege } from "@/server/http";
import { abonnementValide, abonner, clePublique, desabonner, nombreAppareils, pushActif } from "@/server/push";

/** La clé publique pour s'abonner, et le nombre d'appareils de la personne qui reçoivent ses rappels. */
export const GET = protege(async (_req, u) => ok({ actif: pushActif(), cle: clePublique(), appareils: await nombreAppareils(u.id) }));

/** Cet appareil reçoit les rappels. */
export const POST = protege(async (req, u) => {
  if (!pushActif()) return erreur("Les rappels ne sont pas encore disponibles.", 503);
  const c = await lireJson<{ abonnement?: unknown }>(req);
  if (!abonnementValide(c?.abonnement)) return erreur("Abonnement illisible. Réessayez.");
  await abonner(u.id, c.abonnement);
  return ok({ ok: true }, 201);
});

/** Cet appareil ne reçoit plus les rappels. */
export const DELETE = protege(async (req, u) => {
  const c = await lireJson<{ endpoint?: unknown }>(req);
  if (typeof c?.endpoint !== "string") return erreur("Appareil inconnu.");
  await desabonner(u.id, c.endpoint);
  return ok({ ok: true });
});
