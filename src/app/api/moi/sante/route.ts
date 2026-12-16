import { ok, protege } from "@/server/http";
import { retirerAccordSante } from "@/server/memoire";

/** Retirer l'accord santé (RGPD art. 7.3 : aussi simple que de le donner). Les informations de santé sont effacées. */
export const DELETE = protege(async (_req, u) => ok({ ok: true, effacees: await retirerAccordSante(u.id) }));
