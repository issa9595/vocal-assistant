import { erreur, limite, lireJson, ok, protege } from "@/server/http";
import { q } from "@/server/db";
import { coffreActif } from "@/server/coffre";
import { ajouterBoite, lireBoite, listerBoites } from "@/server/mails";
import { fournisseurDe } from "@/lib/boites";

/** Les boîtes branchées, la dernière synthèse et le nombre de mails lus ces 7 derniers jours. */
export const GET = protege(async (_req, u) => {
  const [boites, [synthese], [n]] = await Promise.all([
    listerBoites(u.id),
    q("SELECT semaine, contenu, nb_mails, cree FROM syntheses WHERE utilisateur = $1 ORDER BY cree DESC LIMIT 1", [u.id]),
    q<{ n: number }>("SELECT count(*)::int AS n FROM mails WHERE utilisateur = $1 AND recu > now() - interval '7 days'", [u.id]),
  ]);
  return ok({ actif: coffreActif(), boites, synthese: synthese ?? null, mails_semaine: n.n });
});

/** Brancher une boîte : accord explicite, adresse, mot de passe d'application ; essai de connexion avant d'enregistrer. */
export const POST = protege(async (req, u) => {
  const trop = limite(`boite:${u.id}`, 8, 10 * 60_000); if (trop) return trop;
  const c = await lireJson<{ adresse?: unknown; hote?: unknown; mdp?: unknown; accord?: unknown }>(req);
  if (c?.accord !== true) return erreur("Cochez l'accord pour que Lumia lise cette boîte.");
  const adresse = typeof c.adresse === "string" ? c.adresse.trim().toLowerCase().slice(0, 254) : "";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adresse)) return erreur("Adresse mail illisible.");
  const mdp = typeof c.mdp === "string" ? c.mdp.replace(/\s+/g, "") : "";
  if (mdp.length < 4 || mdp.length > 200) return erreur("Collez le mot de passe d'application.");
  const hote = fournisseurDe(adresse)?.hote ?? (typeof c.hote === "string" ? c.hote.trim().toLowerCase() : "");
  if (!hote) return erreur("Indiquez le serveur de cette boîte (par exemple imap.exemple.fr).");
  const probleme = await ajouterBoite(u.id, adresse, hote, mdp);
  if (probleme) return erreur(probleme);
  // La première lecture tout de suite, sans faire attendre la réponse.
  const [b] = await q<{ id: string }>("SELECT id FROM connexions WHERE utilisateur = $1 AND adresse = $2", [u.id, adresse]);
  if (b) lireBoite(b.id).catch((e) => console.error("[mails]", (e as Error).message));
  return ok({ ok: true }, 201);
});
