import { ok, protege } from "@/server/http";
import { listerFiches } from "@/server/memoire";

/** Ce que Lumia sait de la personne (page « Mémoire »). */
export const GET = protege(async (_req, u) => ok({ fiches: await listerFiches(u.id) }));
