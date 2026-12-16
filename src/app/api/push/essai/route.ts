import { erreur, limite, ok, protege } from "@/server/http";
import { envoyer } from "@/server/push";

/** Une notification d'essai sur tous les appareils de la personne. */
export const POST = protege(async (_req, u) => {
  const trop = limite(`push-essai:${u.id}`, 5, 10 * 60_000); if (trop) return trop;
  const n = await envoyer(u.id, { title: "Lumia", body: "Les rappels marchent sur cet appareil.", url: "/app" });
  if (!n) return erreur("Aucun appareil n'a reçu l'essai. Réactivez les rappels sur ce téléphone.", 404);
  return ok({ appareils: n });
});
