import { createHash, randomInt } from "node:crypto";

/**
 * Code d'invitation : 12 caractères sans 0/O ni 1/I/L, écrits XXXX-XXXX-XXXX (deploiement/inviter.sh).
 * Saisi à la main, il peut arriver en minuscules, avec des espaces ou sans tirets : on normalise.
 */
export const normaliserCode = (code: unknown) => (typeof code === "string" ? code : "").toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 40);
export const codeBienForme = (n: string) => /^[2-9A-HJKMNP-Z]{12}$/.test(n);
export const empreinteCode = (n: string) => createHash("sha256").update(`lumia-invitation:${n}`).digest("hex");

/** Les invitations jamais servies et expirées : effacées (la note peut porter le prénom d'un tiers). */
export async function purgerInvitations(): Promise<number> {
  const { q } = await import("./db");
  return (await q("DELETE FROM invitations WHERE utilise_le IS NULL AND expire < now() RETURNING 1")).length;
}

// ===== Parrainage : chaque membre invite lui-même quelques proches =====
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
/** Combien d'invitations un membre peut avoir en même temps (en attente ou déjà servies). */
export const PARRAINAGE_MAX = 3;
const JOURS_VALIDITE = 30;

/** Un code neuf, même alphabet que deploiement/inviter.sh, tiré par crypto (pas Math.random). */
export function genererCode(): string {
  const n = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `${n.slice(0, 4)}-${n.slice(4, 8)}-${n.slice(8)}`;
}

export interface Parrainage { cree: Date; expire: Date; utilise_le: Date | null; note: string | null }

/** Les invitations d'un membre qui comptent : en attente (pas expirées) ou servies. */
export async function listerParrainages(u: string): Promise<Parrainage[]> {
  const { q } = await import("./db");
  return q<Parrainage>("SELECT cree, expire, utilise_le, note FROM invitations WHERE invite_par = $1 AND (utilise_le IS NOT NULL OR expire > now()) ORDER BY cree DESC", [u]);
}

/**
 * Crée une invitation au nom d'un membre, dans la limite de PARRAINAGE_MAX. Sous verrou de la personne :
 * deux clics simultanés ne dépassent pas la limite. Renvoie le code en clair (seule fois où il existe),
 * ou null si la limite est atteinte.
 */
export async function creerParrainage(u: string, note: string): Promise<string | null> {
  const { transaction } = await import("./db");
  return transaction(async (c) => {
    await c.query("SELECT 1 FROM utilisateurs WHERE id = $1 FOR NO KEY UPDATE", [u]);
    const n = (await c.query<{ n: number }>("SELECT count(*)::int AS n FROM invitations WHERE invite_par = $1 AND (utilise_le IS NOT NULL OR expire > now())", [u])).rows[0].n;
    if (n >= PARRAINAGE_MAX) return null;
    const code = genererCode();
    await c.query(`INSERT INTO invitations (code_hash, note, expire, invite_par) VALUES ($1, NULLIF($2, ''), now() + interval '${JOURS_VALIDITE} days', $3)`, [empreinteCode(normaliserCode(code)), note, u]);
    return code;
  });
}
