import { erreur, lireJson, ok, protege } from "@/server/http";
import { fermerSession, verifier } from "@/server/auth";
import { limite } from "@/server/http";
import { q } from "@/server/db";

export const GET = protege(async (_req, u) => ok({ prenom: u.prenom, email: u.email, ia_lue: u.ia_lue, accord_sante: u.accord_sante }));

/** Suppression réelle du compte et de toutes ses données (cascade en base). */
export const DELETE = protege(async (req, u) => {
  const trop = limite(`suppression:${u.id}`, 5, 15 * 60_000); if (trop) return trop;
  const c = await lireJson<{ mdp?: string }>(req);
  const r = await q<{ mdp_hash: string }>("SELECT mdp_hash FROM utilisateurs WHERE id = $1", [u.id]);
  if (!r[0] || typeof (c?.mdp ?? "") !== "string" || !(await verifier(c?.mdp ?? "", r[0].mdp_hash))) return erreur("Mot de passe incorrect.", 403); // 401 voudrait dire « session expirée » pour l'interface
  await fermerSession();
  // Les invitations qu'elle a créées et qui n'ont pas servi partent avec elle (la note dit pour qui) ;
  // celles qui ont servi restent, sans lien vers elle, puisque le compte invité existe.
  await q("DELETE FROM invitations WHERE invite_par = $1 AND utilise_le IS NULL", [u.id]);
  await q("DELETE FROM utilisateurs WHERE id = $1", [u.id]);
  return ok({ ok: true });
});
