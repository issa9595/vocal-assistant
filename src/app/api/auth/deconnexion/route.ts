import type { NextRequest } from "next/server";
import { erreur, ok, origineSure } from "@/server/http";
import { fermerSession } from "@/server/auth";

export async function POST(req: NextRequest) {
  if (!origineSure(req)) return erreur("Origine refusée.", 403);
  await fermerSession();
  return ok({ ok: true });
}
