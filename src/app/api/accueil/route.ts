import { ok, protege } from "@/server/http";
import { q } from "@/server/db";
import { ajouterJours, debutJour, jourCle } from "@/lib/temps";
import { perimee, type Proposition } from "@/server/propositions";

interface Ligne { id: string; titre: string; debut: Date; fin: Date; origine: string; fait: boolean }

/** Ce que l'accueil montre d'abord : la prochaine échéance et ce qui reste aujourd'hui et demain. */
export const GET = protege(async (_req, u) => {
  const maintenant = new Date();
  await q("UPDATE utilisateurs SET vu = now() WHERE id = $1 AND vu < now() - interval '1 day'", [u.id]);
  const auj = jourCle(maintenant), dem = ajouterJours(auj, 1);
  const [echeance] = await q<{ id: string; titre: string; debut: Date; proposition: string }>(
    "SELECT id, titre, debut, proposition FROM evenements WHERE utilisateur = $1 AND echeance AND debut > now() ORDER BY debut LIMIT 1", [u.id]);
  let etapes: { total: number; faites: number; prochaine: Ligne | null } | null = null;
  if (echeance?.proposition) {
    const e = await q<Ligne>("SELECT id, titre, debut, fin, origine, fait FROM evenements WHERE utilisateur = $1 AND proposition = $2 AND NOT echeance ORDER BY debut", [u.id, echeance.proposition]);
    etapes = { total: e.length, faites: e.filter((x) => x.fait).length, prochaine: e.find((x) => !x.fait && new Date(x.fin) > maintenant) ?? null };
  }
  const lignes = (a: Date, b: Date) => q<Ligne>("SELECT id, titre, debut, fin, origine, fait FROM evenements WHERE utilisateur = $1 AND fin > $2 AND debut < $3 ORDER BY debut", [u.id, a, b]);
  const [aujourdhui, demain, [attente]] = await Promise.all([
    lignes(maintenant, debutJour(dem)), lignes(debutJour(dem), debutJour(ajouterJours(dem, 1))),
    // Une proposition laissée « pour plus tard » reste joignable depuis l'accueil (7 jours).
    q<Proposition>("SELECT id, genre, titre, contenu, statut, cree FROM propositions WHERE utilisateur = $1 AND statut = 'proposee' AND cree > now() - interval '7 days' ORDER BY cree DESC LIMIT 1", [u.id]),
  ]);
  // Plus proposée si son moment est passé (échéance, ajout, nouvel horaire).
  const enAttente = attente && !perimee(attente)?.definitif ? { id: attente.id, titre: attente.titre } : null;
  return ok({ prenom: u.prenom, ia_lue: u.ia_lue, accueil_fait: u.accueil_fait, attente: enAttente, echeance: echeance ? { ...echeance, etapes } : null, aujourdhui, demain });
});
