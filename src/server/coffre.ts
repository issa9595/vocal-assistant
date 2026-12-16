/**
 * Le chiffrement des secrets des connexions (mots de passe d'application). AES-256-GCM, clé de 32 octets
 * en base64 dans LUMIA_CLE_CONNEXIONS (.env du serveur, jamais en base ni dans le dépôt) : une copie de
 * la base seule ne permet pas de lire les mots de passe. Sans clé, les connexions sont désactivées.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function cle(): Buffer | null {
  const b = process.env.LUMIA_CLE_CONNEXIONS ? Buffer.from(process.env.LUMIA_CLE_CONNEXIONS, "base64") : null;
  return b && b.length === 32 ? b : null;
}
export const coffreActif = () => cle() !== null;

/** « v1.iv.tag.chiffré », en base64. */
export function chiffrer(clair: string): string {
  const k = cle(); if (!k) throw new Error("Coffre sans clé");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const corps = Buffer.concat([c.update(clair, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), corps.toString("base64")].join(".");
}

export function dechiffrer(enveloppe: string): string {
  const k = cle(); if (!k) throw new Error("Coffre sans clé");
  const [v, iv, tag, corps] = enveloppe.split(".");
  if (v !== "v1" || !iv || !tag || !corps) throw new Error("Enveloppe illisible");
  const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(corps, "base64")), d.final()]).toString("utf8");
}
