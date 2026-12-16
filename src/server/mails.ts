/**
 * Les boîtes mail branchées (IMAP, mot de passe d'application) : ajout après un vrai essai de connexion,
 * lecture de la boîte de réception toutes les 30 minutes, extraits gardés 30 jours pour la synthèse.
 * Lecture seule : Lumia ne marque rien comme lu, ne déplace rien, n'envoie rien.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { q } from "./db";
import { chiffrer, coffreActif, dechiffrer } from "./coffre";
import { hoteValide } from "@/lib/boites";

export const BOITES_MAX = 6;
const JOURS_GARDES = 30;
const LOT_MAX = 150;

/** Une adresse IP privée, locale ou réservée : un serveur mail « autre » ne doit jamais y mener (SSRF). */
export function ipInterne(ip: string): boolean {
  // IPv6 : boucle, non spécifiée, lien local, privée, IPv4 encapsulée (::ffff:, NAT64, 6to4) : aucun serveur mail public n'en a besoin.
  if (isIP(ip) === 6) return /^(::1?$|fe[89ab]|fc|fd|::ffff:|64:ff9b:|2002:)/i.test(ip);
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/**
 * L'adresse publique où joindre le serveur, ou null. La connexion se fait ensuite sur CETTE adresse : une
 * seconde résolution DNS (au moment de se connecter, ou 30 minutes plus tard) pourrait mener ailleurs.
 */
async function adresseSure(hote: string): Promise<string | null> {
  if (!hoteValide(hote)) return null;
  try { const r = await lookup(hote, { all: true }); return r.length > 0 && r.every((x) => !ipInterne(x.address)) ? r[0].address : null; }
  catch { return null; }
}

/** servername : le certificat TLS est vérifié pour le nom du serveur, même si l'on se connecte à son adresse IP. */
function client(hote: string, ip: string, port: number, adresse: string, mdp: string) {
  return new ImapFlow({ host: ip, servername: hote, port, secure: true, auth: { user: adresse, pass: mdp }, logger: false, socketTimeout: 30_000, greetingTimeout: 15_000, connectionTimeout: 15_000 });
}

/** Le message à montrer quand la connexion échoue (sans détail technique). */
function raison(e: unknown): string {
  const m = `${(e as { responseText?: string }).responseText ?? ""} ${(e as Error).message ?? ""}`;
  if (/auth|credential|password|login|LOGIN|invalid/i.test(m)) return "Adresse ou mot de passe d'application refusé. Vérifiez que c'est bien un mot de passe d'application, pas votre mot de passe habituel.";
  if (/timeout|ETIMEDOUT|ECONNREFUSED|ENOTFOUND/i.test(m)) return "Le serveur de cette boîte ne répond pas. Vérifiez son nom.";
  return "Connexion impossible à cette boîte.";
}

export interface Boite { id: string; adresse: string; hote: string; accord_le: Date; derniere_lecture: Date | null; erreur: string | null }
export const listerBoites = (u: string) => q<Boite>("SELECT id, adresse, hote, accord_le, derniere_lecture, erreur FROM connexions WHERE utilisateur = $1 AND source = 'mail' ORDER BY cree", [u]);

/** Ajoute une boîte après un VRAI essai de connexion. Renvoie un message d'erreur, ou null si c'est fait. */
export async function ajouterBoite(u: string, adresse: string, hote: string, mdp: string): Promise<string | null> {
  if (!coffreActif()) return "La lecture des mails n'est pas encore en service.";
  if ((await listerBoites(u)).length >= BOITES_MAX) return `${BOITES_MAX} boîtes au plus.`;
  const ip = await adresseSure(hote);
  if (!ip) return "Ce serveur de mail n'est pas valable.";
  const c = client(hote, ip, 993, adresse, mdp);
  try { await c.connect(); await c.logout(); }
  catch (e) { c.close(); return raison(e); }
  await q(`INSERT INTO connexions (utilisateur, source, adresse, hote, secret_chiffre, accord_le) VALUES ($1,'mail',$2,$3,$4, now())
           ON CONFLICT (utilisateur, adresse) DO UPDATE SET hote = $3, secret_chiffre = $4, accord_le = now(), erreur = NULL`, [u, adresse, hote, chiffrer(mdp)]);
  return null;
}

/** « Déconnecter » : la boîte, son mot de passe chiffré et tous ses extraits sont effacés. */
export async function retirerBoite(u: string, id: string): Promise<boolean> {
  return (await q("DELETE FROM connexions WHERE utilisateur = $1 AND id = $2 RETURNING 1", [u, id])).length > 0;
}

/** Le texte lisible d'un mail, sans citations ni signatures longues, borné. */
export function extrait(texte: string, max = 1500): string {
  return texte.split("\n").filter((l) => !/^\s*>/.test(l)).join("\n")
    .replace(/(^|\n)(--\s*\n|Envoyé de mon |Sent from my )[\s\S]*$/, "")
    .replace(/https?:\/\/\S{40,}/g, "[lien]").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
}

/** Lit les nouveaux mails d'une boîte (7 derniers jours au plus, LOT_MAX au plus). Renvoie le nombre lu. */
export async function lireBoite(id: string): Promise<number> {
  const [b] = await q<{ utilisateur: string; adresse: string; hote: string; port: number; secret_chiffre: string; derniere_lecture: Date | null }>(
    "SELECT utilisateur, adresse, hote, port, secret_chiffre, derniere_lecture FROM connexions WHERE id = $1", [id]);
  if (!b) return 0;
  // Revérifié à chaque lecture : le nom a pu changer d'adresse depuis l'ajout de la boîte.
  const ip = await adresseSure(b.hote);
  if (!ip) {
    await q("UPDATE connexions SET derniere_lecture = now(), erreur = $2 WHERE id = $1", [id, "Le serveur de cette boîte ne répond pas. Vérifiez son nom."]);
    return 0;
  }
  const c = client(b.hote, ip, b.port, b.adresse, dechiffrer(b.secret_chiffre));
  let n = 0;
  try {
    await c.connect();
    const verrou = await c.getMailboxLock("INBOX", { readOnly: true });
    try {
      const depuis = new Date(Math.max(Date.now() - 7 * 86_400_000, (b.derniere_lecture?.getTime() ?? 0) - 86_400_000));
      const connus = new Set((await q<{ uid: string }>("SELECT uid::text FROM mails WHERE connexion = $1 AND recu >= $2", [id, depuis])).map((x) => x.uid));
      const uids = ((await c.search({ since: depuis }, { uid: true })) || []).filter((x) => !connus.has(String(x))).slice(-LOT_MAX);
      if (uids.length) {
        for await (const m of c.fetch(uids, { uid: true, envelope: true, internalDate: true, source: { maxLength: 80_000 } }, { uid: true })) {
          const p = await simpleParser(m.source ?? Buffer.alloc(0)).catch(() => null);
          const de = m.envelope?.from?.[0];
          const texte = p?.text || (p?.html ? String(p.html).replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, " ") : "");
          await q(`INSERT INTO mails (connexion, utilisateur, uid, recu, expediteur, sujet, extrait) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (connexion, uid) DO NOTHING`,
            [id, b.utilisateur, m.uid, m.internalDate ?? m.envelope?.date ?? new Date(), (de?.name ? `${de.name} <${de.address}>` : de?.address ?? "inconnu").slice(0, 200), (m.envelope?.subject ?? "(sans sujet)").slice(0, 300), extrait(texte)]);
          n++;
        }
      }
    } finally { verrou.release(); }
    await c.logout();
    await q("UPDATE connexions SET derniere_lecture = now(), erreur = NULL WHERE id = $1", [id]);
  } catch (e) {
    c.close();
    await q("UPDATE connexions SET derniere_lecture = now(), erreur = $2 WHERE id = $1", [id, raison(e)]);
  }
  return n;
}

let enCours = false;
/** Toutes les minutes : les 2 boîtes les moins récemment lues, si leur lecture date de 30 min ou plus. */
export async function lireBoitesDues(): Promise<void> {
  if (enCours || !coffreActif()) return;
  enCours = true;
  try {
    const dues = await q<{ id: string }>("SELECT id FROM connexions WHERE source = 'mail' AND (derniere_lecture IS NULL OR derniere_lecture < now() - interval '30 minutes') ORDER BY derniere_lecture NULLS FIRST LIMIT 2");
    for (const d of dues) await lireBoite(d.id);
    await q(`DELETE FROM mails WHERE recu < now() - interval '${JOURS_GARDES} days'`);
  } finally { enCours = false; }
}
