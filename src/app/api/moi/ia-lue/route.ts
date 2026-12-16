import { ok, protege } from "@/server/http";
import { q } from "@/server/db";

export const POST = protege(async (_req, u) => { await q("UPDATE utilisateurs SET ia_lue = true WHERE id = $1", [u.id]); return ok({ ok: true }); });
