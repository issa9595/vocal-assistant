import { ok } from "@/server/http";
import { q } from "@/server/db";

export async function GET() {
  try { await q("SELECT 1"); return ok({ etat: "ok" }); }
  catch (e) { console.error("[sante] base injoignable :", (e as Error).message); return ok({ etat: "base injoignable" }, 503); }
}
