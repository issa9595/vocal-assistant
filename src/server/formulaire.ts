/** Enregistrement du formulaire d'accueil : le même code pour la route et pour les tests. */
import { transaction } from "./db";
import { fichesDepuis, reponsesGardees, type Reponses } from "./accueil";
import { FICHES_MAX_COMPTE, insererFiche, retirerAccordSante, supprimer, verrouPersonne } from "./memoire";

/**
 * Formulaire rempli (fiches créées) ou passé. Renvoie le nombre de fiches créées, et si la mémoire
 * pleine en a refusé (la page le dit : sinon la personne croirait Lumia au courant).
 */
export async function enregistrerFormulaire(u: string, r: Reponses): Promise<{ creees: number; plein: boolean }> {
  // Sans aucun choix santé dans l'envoi (réponses précédentes pas chargées), la santé du formulaire
  // reste telle quelle : fiche, et réponse gardée.
  const sansSante = r.sante_accord === undefined;
  const fiches = r.passer ? [] : fichesDepuis(r).filter((f) => !sansSante || !f.sante);
  let creees = 0; let plein = false;
  const accordAvant = await transaction(async (c) => {
    const accord = await verrouPersonne(c, u);
    const [avant] = (await c.query<{ r: Reponses | null }>("SELECT accueil_reponses AS r FROM utilisateurs WHERE id = $1", [u])).rows;
    if (!r.passer && r.sante_accord === true) {
      await c.query("UPDATE utilisateurs SET accord_sante = true, accord_sante_le = now() WHERE id = $1", [u]);
      // Une information de santé dite en conversation attendait cet accord : elle devient active.
      await c.query("UPDATE fiches SET statut = 'active' WHERE utilisateur = $1 AND statut = 'attente_accord'", [u]);
    }
    // Le formulaire est la source de ses propres fiches : un nouvel envoi REMPLACE les réponses
    // précédentes (corriger ses horaires ne doit pas laisser deux horaires contradictoires).
    if (!r.passer) {
      const gardees = reponsesGardees(r);
      // Une réponse santé RETIRÉE (case décochée, champ vidé) part avec ses traces dans la conversation :
      // sinon le modèle la relirait. Précisée ou corrigée, l'information reste vraie : la conversation reste.
      const santeAvant = avant?.r?.sante_accord === true ? String(avant.r.sante ?? "") : "";
      if (!sansSante && santeAvant && !gardees.sante) await supprimer(c, u, "origine = 'accueil' AND sante", [], true, false);
      // Seules les réponses qui ont CHANGÉ sont remplacées : une réponse renvoyée telle quelle garde sa
      // fiche, et la contradiction en cours sur elle (une suppression l'emporterait sans réponse).
      const textes = fiches.map((f) => f.texte);
      await supprimer(c, u, `origine = 'accueil' AND NOT (texte = ANY($2::text[]))${sansSante ? " AND NOT sante" : ""}`, [textes], false);
      if (sansSante) { gardees.sante_accord = avant?.r?.sante_accord === true; gardees.sante = avant?.r?.sante ?? ""; }
      await c.query("UPDATE utilisateurs SET accueil_reponses = $2 WHERE id = $1", [u, JSON.stringify(gardees)]);
    }
    // Doublons (double envoi, formulaire rempli deux fois) refusés par la base ; le plafond de la
    // mémoire vaut aussi ici, sinon des envois répétés la gonfleraient sans fin.
    // Les réponses renvoyées telles quelles ont déjà leur fiche : elles ne prennent pas de place sous le
    // plafond (sinon, mémoire pleine, c'est la réponse modifiée qui serait coupée).
    const [{ n, deja }] = (await c.query<{ n: number; deja: string[] }>(
      `SELECT count(*)::int AS n, coalesce(array_agg(texte) FILTER (WHERE origine = 'accueil' AND statut IN ('active','attente_accord')), '{}') AS deja
       FROM fiches WHERE utilisateur = $1 AND statut <> 'remplacee'`, [u])).rows;
    const nouvelles = fiches.filter((x) => !deja.includes(x.texte));
    plein = nouvelles.length > FICHES_MAX_COMPTE - n;
    for (const f of nouvelles.slice(0, Math.max(0, FICHES_MAX_COMPTE - n))) if (await insererFiche(c, u, { ...f, statut: "active", origine: "accueil" })) creees++;
    await c.query("UPDATE utilisateurs SET accueil_fait = true WHERE id = $1", [u]);
    return accord === true;
  });
  // Décocher la case santé, c'est retirer l'accord (RGPD art. 7.3) : tout ce qui est santé s'efface.
  // Seulement sur une case décochée EXPLICITEMENT (false) : un envoi incomplet ne retire rien.
  if (!r.passer && r.sante_accord === false && accordAvant) await retirerAccordSante(u);
  return { creees, plein };
}
