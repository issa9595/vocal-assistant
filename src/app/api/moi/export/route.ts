import { NextResponse } from "next/server";
import { protege } from "@/server/http";
import { q } from "@/server/db";

/** Toutes les données de la personne, dans un fichier lisible (droit à la portabilité). */
export const GET = protege(async (_req, u) => {
  const [evenements, messages, propositions, fiches, conflits, usage, [compte], invitation, parrainages, appareils, courses, boites, mails, syntheses, depenses] = await Promise.all([
    q("SELECT titre, debut, fin, origine, echeance, fait, lieu, trajet_min, cree FROM evenements WHERE utilisateur = $1 ORDER BY debut", [u.id]),
    q("SELECT auteur, texte, cree FROM messages WHERE utilisateur = $1 ORDER BY cree", [u.id]),
    q("SELECT genre, titre, contenu, statut, cree, posee FROM propositions WHERE utilisateur = $1 ORDER BY cree", [u.id]),
    // Ce que Lumia sait de la personne : invisible dans l'app, mais dû au titre du droit d'accès.
    q("SELECT f.genre, f.theme, f.texte, f.citation, f.sante, f.statut, f.origine, f.cree, f.invalide_le, s.texte AS remplacee_par, (SELECT array_agg(m.cree ORDER BY m.cree) FROM traces t JOIN messages m ON m.id = t.message WHERE t.fiche = f.id) AS dite_dans_les_messages_du FROM fiches f LEFT JOIN fiches s ON s.id = f.remplacee_par WHERE f.utilisateur = $1 ORDER BY f.cree", [u.id]),
    q("SELECT c.question, c.demande, c.statut, c.cree, a.texte AS fiche_connue, n.texte AS fait_nouveau FROM conflits c JOIN fiches a ON a.id = c.ancienne LEFT JOIN fiches n ON n.id = c.nouvelle WHERE c.utilisateur = $1 ORDER BY c.cree", [u.id]),
    q("SELECT jour, n AS demandes FROM usage_assistant WHERE utilisateur = $1 ORDER BY jour", [u.id]),
    q("SELECT cree AS compte_cree, vu AS derniere_activite, accord_sante, accord_sante_le, accueil_fait, accueil_reponses AS reponses_formulaire_accueil, domicile, transport, budget_mois_cts / 100.0 AS budget_mensuel_euros, ia_lue, memoire_coupee AS conversation_relue_depuis FROM utilisateurs WHERE id = $1", [u.id]),
    // L'invitation qui a servi à créer le compte (la note dit souvent le prénom). Le code n'est pas gardé.
    q("SELECT note, cree AS invitation_creee, utilise_le AS invitation_utilisee FROM invitations WHERE utilise_par = $1", [u.id]),
    // Les invitations que la personne a créées pour ses proches (la note dit pour qui ; le code n'est pas gardé).
    q("SELECT note, cree, expire, utilise_le FROM invitations WHERE invite_par = $1 ORDER BY cree", [u.id]),
    // Les appareils qui reçoivent les rappels (la date seulement : l'adresse d'abonnement est technique).
    q("SELECT cree AS active_le FROM abonnements_push WHERE utilisateur = $1 ORDER BY cree", [u.id]),
    q("SELECT texte, coche, cree FROM courses WHERE utilisateur = $1 ORDER BY cree", [u.id]),
    // Les boîtes branchées (jamais le mot de passe, même chiffré), les extraits de mails et les synthèses.
    q("SELECT adresse, hote, accord_le, derniere_lecture, cree FROM connexions WHERE utilisateur = $1 ORDER BY cree", [u.id]),
    q("SELECT m.recu, c.adresse AS boite, m.expediteur, m.sujet, m.extrait FROM mails m JOIN connexions c ON c.id = m.connexion WHERE m.utilisateur = $1 ORDER BY m.recu", [u.id]),
    q("SELECT semaine, contenu, nb_mails, cree FROM syntheses WHERE utilisateur = $1 ORDER BY cree", [u.id]),
    q("SELECT montant_cts / 100.0 AS montant_euros, categorie, libelle, jour, cree FROM depenses WHERE utilisateur = $1 ORDER BY jour, cree", [u.id]),
  ]);
  const corps = JSON.stringify({ exporte_le: new Date().toISOString(), compte: { prenom: u.prenom, email: u.email, ...compte, invitation: invitation[0] ?? null, invitations_creees: parrainages, rappels_actives_sur: appareils, liste_de_courses: courses, depenses, boites_mail: boites, extraits_de_mails: mails, syntheses_de_mails: syntheses }, ce_que_lumia_sait_de_vous: fiches, contradictions: conflits, usage_assistant: usage, evenements, messages, propositions }, null, 2);
  return new NextResponse(corps, { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="mes-donnees-lumia.json"', "Cache-Control": "no-store" } });
});
