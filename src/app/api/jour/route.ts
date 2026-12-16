import { erreur, ok, protege } from "@/server/http";
import { q } from "@/server/db";
import { ajouterJours, debutJour, jourCle } from "@/lib/temps";

/** Une journée : ses évènements, la conversation de ce jour, et les jours de la semaine qui ont des étapes Lumia. */
export const GET = protege(async (req, u) => {
  const cle = req.nextUrl.searchParams.get("d") ?? jourCle(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cle)) return erreur("Date illisible.");
  const debut = debutJour(cle), fin = debutJour(ajouterJours(cle, 1));
  const semaineDebut = debutJour(ajouterJours(cle, -3)), semaineFin = debutJour(ajouterJours(cle, 4));
  const [evenements, messages, marques] = await Promise.all([
    q(`SELECT e.id, e.titre, e.debut, e.fin, e.origine, e.echeance, e.fait, e.proposition, e.lieu, e.trajet_min, e.trajet_calcule IS NOT NULL AS trajet_tente,
        -- Une étape : un moment d'un PLAN posé par Lumia (un simple rendez-vous ajouté par Lumia n'en est pas une).
        (NOT e.echeance AND EXISTS (SELECT 1 FROM propositions p WHERE p.id = e.proposition AND p.genre = 'plan')) AS etape
      FROM evenements e WHERE e.utilisateur = $1 AND e.fin > $2 AND e.debut < $3 ORDER BY e.debut`, [u.id, debut, fin]),
    q("SELECT id, auteur, texte, proposition, cree FROM messages WHERE utilisateur = $1 AND cree >= $2 AND cree < $3 ORDER BY cree", [u.id, debut, fin]),
    q<{ debut: Date; echeance: boolean }>("SELECT debut, echeance FROM evenements WHERE utilisateur = $1 AND origine = 'lumia' AND debut >= $2 AND debut < $3", [u.id, semaineDebut, semaineFin]),
  ]);
  const jours: Record<string, { lumia: boolean; echeance: boolean }> = {};
  for (const m of marques) {
    const k = jourCle(new Date(m.debut));
    jours[k] = { lumia: true, echeance: (jours[k]?.echeance ?? false) || m.echeance };
  }
  return ok({ jour: cle, evenements, messages, jours });
});
