import { PageTexte } from "@/ui/PageTexte";
import { editeur } from "@/server/editeur";

export const metadata = { title: "Confidentialité" };
export const dynamic = "force-dynamic";

export default function Confidentialite() {
  const e = editeur();
  return (
    <PageTexte titre="Politique de confidentialité">
      <p>Version du 12 novembre 2026. Responsable du traitement : {e.nom}{e.contact ? `, joignable à ${e.contact}` : ""}.</p>
      <h2>Ce que nous collectons</h2>
      <ul>
        <li>Votre prénom, votre adresse e-mail et votre mot de passe (enregistré sous forme chiffrée, jamais en clair).</li>
        <li>Si vous avez reçu une invitation : la note de la personne qui vous a invité (souvent votre prénom) et la date. Le code lui-même n&apos;est pas gardé, seulement une empreinte qui ne permet pas de le retrouver. Tout part avec votre compte ; une invitation jamais utilisée est effacée à son expiration.</li>
        <li>Si vous invitez un proche : le prénom que vous notez (facultatif) et l&apos;état de l&apos;invitation (en attente, utilisée). Le lien de parrainage entre vous et la personne invitée est gardé tant que vos deux comptes existent ; supprimer votre compte ne supprime pas le sien.</li>
        <li>Les moments de votre agenda, votre liste de courses, vos dépenses et votre budget du mois, les plans proposés par Lumia et vos échanges avec Lumia. La liste de courses n&apos;est pas envoyée à Google : seuls les articles que vous dites à Lumia passent par Gemini, dans votre phrase.</li>
        <li>Ce que vous dites de vous à Lumia (vos horaires, vos habitudes, vos proches, vos contraintes) : elle le retient pour mieux vous comprendre. Quand une information nouvelle contredit ce qu&apos;elle savait, elle vous demande au lieu de remplacer.</li>
        <li>Des informations de santé (une allergie, un régime) seulement si vous l&apos;acceptez expressément : Lumia vous le demande avant d&apos;en retenir une. Sans accord, elle ne l&apos;ajoute pas à ce qu&apos;elle sait de vous, et une information qui attend votre réponse est effacée au bout de 24 heures, ainsi que le message où vous l&apos;avez dite. Le formulaire d&apos;accueil a une case dédiée à la santé : n&apos;en mettez pas dans les autres champs.</li>
      </ul>
      <h2>Pourquoi</h2>
      <p>Pour faire fonctionner le service que vous demandez : comprendre vos échéances, proposer un plan et tenir votre agenda (exécution du service, article 6.1.b du RGPD). Les informations de santé reposent sur votre consentement explicite (article 9.2.a du RGPD), que vous pouvez retirer à tout moment, dans « Vos données » ou en le disant à Lumia : elles sont alors effacées, avec les messages où Lumia les a relevées (le vôtre et sa réponse), et Lumia ne relit plus la conversation d&apos;avant. Nous ne vendons rien, nous n&apos;affichons pas de publicité, nous ne faisons pas de profilage commercial.</p>
      <h2>Qui y a accès</h2>
      <ul>
        <li>Le serveur de Lumia : {e.hebergeur}, dans l&apos;{e.paysServeur}.</li>
        <li>Google (Gemini) reçoit le texte de chaque demande, vos derniers échanges, la liste de vos 14 prochains jours et ce que Lumia sait de vous, le temps de comprendre la demande. Google est une société américaine : le transfert repose sur le cadre de protection des données UE-États-Unis. Selon les conditions de l&apos;API Gemini applicables en Europe, Google ne se sert pas de ces échanges pour améliorer ses produits et ne les garde qu&apos;un temps limité, pour détecter les abus.</li>
        <li>Votre navigateur transcrit la voix ; sur Chrome et Safari, il peut passer par le service de reconnaissance de Google ou d&apos;Apple. Lumia ne reçoit jamais l&apos;enregistrement.</li>
        <li>Resend envoie l&apos;e-mail de mot de passe oublié, si vous le demandez.</li>
        <li>Si vous donnez votre domicile : OpenRouteService (HeiGIT, Heidelberg, Allemagne) reçoit votre adresse et les lieux de vos moments, sans votre nom ni le titre des moments, pour calculer le temps de trajet. Lumia ne suit jamais la position de votre téléphone.</li>
        <li>Si vous branchez une boîte mail (avec votre accord, case par case) : Lumia lit les mails reçus dans sa boîte de réception, sans rien modifier ni envoyer. Elle garde l&apos;expéditeur, le sujet et un extrait de chaque mail pendant 30 jours, et le mot de passe d&apos;application chiffré tant que la boîte est branchée. Pour la synthèse de la semaine, ces extraits sont envoyés à Google (Gemini), aux conditions décrites plus haut. « Déconnecter » efface la boîte, son mot de passe et ses extraits.</li>
        <li>Si vous activez les rappels : le service de notification de votre téléphone ou de votre navigateur (Apple, Google ou Mozilla) les achemine. Leur contenu (le titre et l&apos;heure du moment) est chiffré pour votre appareil : ce service ne peut pas le lire. L&apos;adresse d&apos;abonnement de l&apos;appareil est gardée tant que les rappels sont activés.</li>
        <li>Google Drive garde une copie de sauvegarde chiffrée pendant 14 jours. La clé reste chez nous : Google ne peut pas la lire.</li>
      </ul>
      <h2>Combien de temps</h2>
      <p>Tant que votre compte existe. Si vous ne vous connectez plus pendant trois ans, le compte est supprimé. Une copie de sauvegarde chiffrée est gardée 14 jours, puis effacée : sur le serveur de Lumia et dans un espace de sauvegarde Google Drive. La clé ne quitte pas nos mains : Google ne peut pas la lire.</p>
      <h2>Vos droits</h2>
      <p>Accès, rectification, effacement, portabilité, limitation, opposition. Depuis l&apos;app : « Vos données » permet de télécharger toutes vos données et de supprimer votre compte en un geste. Pour savoir ce que Lumia retient de vous, demandez-le-lui (« qu&apos;est-ce que tu sais de moi ? ») ou téléchargez vos données ; pour qu&apos;elle oublie, dites-lui « oublie que… » (ou « oublie tout ») : l&apos;information est effacée avec les messages où Lumia l&apos;a relevée (le vôtre, sa réponse, et votre demande d&apos;oubli), et Lumia ne relit plus la conversation d&apos;avant. Un compteur du nombre de demandes faites à Lumia chaque jour (sans leur contenu) est gardé 3 jours, même après la suppression du compte, pour limiter les abus. Une information effacée peut rester jusqu&apos;à 14 jours dans les sauvegardes chiffrées, le temps qu&apos;elles soient remplacées. Pour le reste, écrivez-nous{e.contact ? ` à ${e.contact}` : ""}. Vous pouvez aussi saisir la CNIL (cnil.fr).</p>
      <h2>Cookies</h2>
      <p>Un seul cookie, nécessaire pour rester connecté. Aucun cookie de mesure d&apos;audience ni de publicité.</p>
    </PageTexte>
  );
}
