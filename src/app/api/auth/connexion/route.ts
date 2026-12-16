import type { NextRequest } from "next/server";
import { erreur, ip, limite, lireJson, ok, origineSure } from "@/server/http";
import { rendre } from "@/lib/rate-limit";
import { ouvrirSession, verifier } from "@/server/auth";
import { q } from "@/server/db";

const ECHEC = "Adresse ou mot de passe incorrect.";
// Empreinte factice : une adresse inconnue coûte le même temps de calcul qu'une vraie (pas de fuite par le chronomètre).
const FACTICE = "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$" + "A".repeat(86) + "==";

export async function POST(req: NextRequest) {
  if (!origineSure(req)) return erreur("Origine refusée.", 403);
  const trop = limite(`connexion:${ip(req)}`, 10, 15 * 60_000); if (trop) return trop;
  const c = await lireJson<{ email?: string; mdp?: string }>(req);
  // 254 : la longueur maximale d'une adresse (emailValide). Sans borne, la clé du limiteur gardée en
  // mémoire pourrait peser 1 Mo par envoi.
  const email = (typeof c?.email === "string" ? c.email : "").trim().toLowerCase().slice(0, 254);
  // Par compte, 10 essais par quart d'heure. L'essai est compté AVANT le mot de passe (sinon des envois
  // simultanés passeraient tous le contrôle pendant le calcul scrypt), puis rendu s'il réussit : les
  // connexions réussies de la personne ne la bloquent jamais.
  const cleCompte = `connexion-compte:${email}`;
  const tropCompte = limite(cleCompte, 10, 15 * 60_000, "Trop d'essais pour ce compte. Réessayez dans quelques minutes."); if (tropCompte) return tropCompte;
  const r = await q<{ id: string; mdp_hash: string }>("SELECT id, mdp_hash FROM utilisateurs WHERE lower(email) = $1", [email]);
  const bon = await verifier(typeof c?.mdp === "string" ? c.mdp : "", r[0]?.mdp_hash ?? FACTICE);
  if (!r[0] || !bon) return erreur(ECHEC, 401);
  rendre(cleCompte);
  await ouvrirSession(r[0].id);
  return ok({ ok: true });
}
