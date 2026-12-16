import type { NextRequest } from "next/server";
import { erreur, ip, limite, lireJson, ok, origineSure } from "@/server/http";
import { emailValide, hacher, mdpValide, ouvrirSession } from "@/server/auth";
import { q, transaction } from "@/server/db";
import { INSCRIPTION_POSSIBLE, SUR_INVITATION } from "@/lib/inscriptions";
import { codeBienForme, empreinteCode, normaliserCode } from "@/server/invitations";

const CODE_REFUSE = "Ce code d'invitation n'est pas valable : il a déjà servi, il a expiré, ou une lettre est mal recopiée.";
const DEJA = "Un compte existe déjà avec cette adresse. Connectez-vous.";
class Refus extends Error { constructor(readonly texte: string, readonly statut: number) { super(texte); } }

export async function POST(req: NextRequest) {
  if (!origineSure(req)) return erreur("Origine refusée.", 403);
  if (!INSCRIPTION_POSSIBLE) return erreur("Les inscriptions sont fermées : Lumia est en usage privé.", 403);
  const trop = limite(`inscription:${ip(req)}`, 5, 15 * 60_000); if (trop) return trop;
  const c = await lireJson<{ prenom?: unknown; email?: unknown; mdp?: unknown; accord?: boolean; code?: unknown }>(req);
  const texte = (v: unknown) => (typeof v === "string" ? v : "");
  const prenom = texte(c?.prenom).trim().slice(0, 60);
  const email = texte(c?.email).trim().toLowerCase().slice(0, 254);
  const code = normaliserCode(c?.code);
  if (SUR_INVITATION && !code) return erreur("Indiquez le code d'invitation que vous avez reçu.");
  if (SUR_INVITATION && !codeBienForme(code)) return erreur(CODE_REFUSE, 403);
  if (!prenom) return erreur("Indiquez votre prénom.");
  if (!emailValide(email)) return erreur("Cette adresse e-mail ne semble pas valide.");
  if (!mdpValide(texte(c?.mdp))) return erreur("Le mot de passe doit faire au moins 10 caractères.");
  if (c?.accord !== true) return erreur("Il faut accepter les conditions pour créer un compte.");
  // Sur invitation, pas de « compte existant » avant que le code soit reconnu : sinon n'importe qui
  // saurait, avec un faux code bien formé, quelles adresses ont un compte.
  if (!SUR_INVITATION) {
    const deja = await q("SELECT 1 FROM utilisateurs WHERE lower(email) = $1", [email]);
    if (deja.length) return erreur(DEJA, 409);
  }
  const mdpHash = await hacher(texte(c?.mdp));
  try {
    // Le compte et l'invitation dans la même transaction : un code ne sert qu'une fois, même envoyé deux
    // fois au même instant, et un compte refusé ne le consomme pas.
    const id = await transaction(async (t) => {
      // Le code d'abord (la ligne reste verrouillée jusqu'à la fin) : une adresse déjà inscrite ne se
      // révèle qu'à qui tient un vrai code, et l'annulation rend le code intact.
      const h = SUR_INVITATION ? empreinteCode(code) : null;
      if (h) {
        const inv = await t.query("UPDATE invitations SET utilise_le = now() WHERE code_hash = $1 AND utilise_le IS NULL AND expire > now() RETURNING 1", [h]);
        if (!inv.rowCount) throw new Refus(CODE_REFUSE, 403);
      }
      // ON CONFLICT : deux inscriptions simultanées à la même adresse donnent « compte existant », pas une
      // erreur de la base (qui écrirait l'adresse dans les journaux).
      const r = await t.query<{ id: string }>("INSERT INTO utilisateurs (email, prenom, mdp_hash) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id", [email, prenom, mdpHash]);
      if (!r.rows.length) throw new Refus(DEJA, 409);
      if (h) await t.query("UPDATE invitations SET utilise_par = $1 WHERE code_hash = $2", [r.rows[0].id, h]);
      return r.rows[0].id;
    });
    await ouvrirSession(id);
    return ok({ ok: true }, 201);
  } catch (e) {
    if (e instanceof Refus) return erreur(e.texte, e.statut);
    throw e;
  }
}
