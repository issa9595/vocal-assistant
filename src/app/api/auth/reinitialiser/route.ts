import type { NextRequest } from "next/server";
import { erreur, ip, limite, lireJson, ok, origineSure } from "@/server/http";
import { empreinte, hacher, mdpValide, ouvrirSession } from "@/server/auth";
import { transaction } from "@/server/db";

export async function POST(req: NextRequest) {
  if (!origineSure(req)) return erreur("Origine refusée.", 403);
  const trop = limite(`reinit:${ip(req)}`, 10, 60 * 60_000); if (trop) return trop;
  const c = await lireJson<{ jeton?: string; mdp?: string }>(req);
  if (typeof c?.mdp !== "string" || typeof (c?.jeton ?? "") !== "string" || !mdpValide(c.mdp)) return erreur("Le mot de passe doit faire au moins 10 caractères.");
  const hash = await hacher(c!.mdp!);
  const id = await transaction(async (t) => {
    const r = await t.query<{ utilisateur: string }>("DELETE FROM reinitialisations WHERE jeton_hash = $1 AND expire > now() RETURNING utilisateur", [empreinte(c?.jeton ?? "")]);
    if (!r.rows[0]) return null;
    await t.query("UPDATE utilisateurs SET mdp_hash = $1 WHERE id = $2", [hash, r.rows[0].utilisateur]);
    await t.query("DELETE FROM sessions WHERE utilisateur = $1", [r.rows[0].utilisateur]);
    // Les autres liens demandés pour ce compte meurent avec le changement ; les liens expirés partent aussi.
    await t.query("DELETE FROM reinitialisations WHERE utilisateur = $1 OR expire < now()", [r.rows[0].utilisateur]);
    return r.rows[0].utilisateur;
  });
  if (!id) return erreur("Ce lien a expiré. Redemandez un nouveau mot de passe.", 410);
  await ouvrirSession(id);
  return ok({ ok: true });
}
