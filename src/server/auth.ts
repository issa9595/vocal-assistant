/**
 * Comptes et sessions, sans service externe.
 * Mots de passe : scrypt (sel aléatoire). Sessions : jeton aléatoire en cookie
 * HttpOnly, seul son empreinte SHA-256 est en base.
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { q, transaction } from "./db";

const scrypt = promisify(scryptCb) as (mdp: string, sel: Buffer, len: number) => Promise<Buffer>;
export const COOKIE = "lumia_session";
const DUREE_SESSION_JOURS = 30;

export interface Utilisateur { id: string; email: string; prenom: string; ia_lue: boolean; accueil_fait: boolean; accord_sante: boolean | null }

export async function hacher(mdp: string): Promise<string> {
  const sel = randomBytes(16);
  const h = await scrypt(mdp, sel, 64);
  return `scrypt$${sel.toString("base64")}$${h.toString("base64")}`;
}

export async function verifier(mdp: string, stocke: string): Promise<boolean> {
  const [algo, selB64, hB64] = stocke.split("$");
  if (algo !== "scrypt" || !selB64 || !hB64) return false;
  const attendu = Buffer.from(hB64, "base64");
  const calcule = await scrypt(mdp, Buffer.from(selB64, "base64"), attendu.length);
  return timingSafeEqual(attendu, calcule);
}

export const empreinte = (jeton: string) => createHash("sha256").update(jeton).digest("hex");
export const jetonAleatoire = () => randomBytes(32).toString("base64url");

export async function ouvrirSession(utilisateur: string): Promise<void> {
  const jeton = jetonAleatoire();
  const expire = new Date(Date.now() + DUREE_SESSION_JOURS * 86_400_000);
  await q("INSERT INTO sessions (jeton_hash, utilisateur, expire) VALUES ($1,$2,$3)", [empreinte(jeton), utilisateur, expire]);
  await q("DELETE FROM sessions WHERE expire < now()");
  await q("UPDATE utilisateurs SET vu = now() WHERE id = $1", [utilisateur]);
  (await cookies()).set(COOKIE, jeton, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", expires: expire,
  });
}

export async function fermerSession(): Promise<void> {
  const jar = await cookies();
  const jeton = jar.get(COOKIE)?.value;
  if (jeton) await q("DELETE FROM sessions WHERE jeton_hash = $1", [empreinte(jeton)]);
  jar.delete(COOKIE);
}

export async function utilisateurCourant(): Promise<Utilisateur | null> {
  const jeton = (await cookies()).get(COOKIE)?.value;
  if (!jeton) return null;
  const r = await q<Utilisateur>(
    `SELECT u.id, u.email, u.prenom, u.ia_lue, u.accueil_fait, u.accord_sante FROM sessions s JOIN utilisateurs u ON u.id = s.utilisateur
     WHERE s.jeton_hash = $1 AND s.expire > now()`, [empreinte(jeton)]);
  return r[0] ?? null;
}

export const emailValide = (e: string) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e) && e.length <= 254;
export const mdpValide = (m: string) => typeof m === "string" && m.length >= 10 && m.length <= 200;

/**
 * Les comptes sans connexion depuis trois ans sont supprimés, comme le promet la politique de
 * confidentialité. Même règle que la suppression par la personne : ses invitations jamais servies partent
 * avec elle, le reste suit par cascade.
 */
export async function purgerComptesInactifs(): Promise<number> {
  return transaction(async (c) => {
    const ids = (await c.query<{ id: string }>("SELECT id FROM utilisateurs WHERE vu < now() - interval '3 years' FOR UPDATE")).rows.map((r) => r.id);
    if (!ids.length) return 0;
    await c.query("DELETE FROM invitations WHERE invite_par = ANY($1) AND utilise_le IS NULL", [ids]);
    await c.query("DELETE FROM utilisateurs WHERE id = ANY($1)", [ids]);
    return ids.length;
  });
}
