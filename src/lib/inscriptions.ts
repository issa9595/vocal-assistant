/**
 * Création de compte. Trois modes :
 * - « fermees » : personne ne crée de compte ;
 * - « invitation » : un compte se crée seulement avec un code à usage unique (deploiement/inviter.sh).
 *   Lumia reste en usage privé, ce qui va avec l'offre gratuite de Gemini (décision d'Antonin du
 *   02/12/2026) ;
 * - « ouvertes » : tout le monde. L'offre gratuite de Gemini n'est pas prévue pour un service ouvert au
 *   public : passer à l'offre payante d'abord, et poser RESEND_API_KEY (mot de passe oublié).
 */
export type ModeInscription = "fermees" | "invitation" | "ouvertes";
export const INSCRIPTIONS = "invitation" as ModeInscription;
export const INSCRIPTIONS_OUVERTES = INSCRIPTIONS === "ouvertes";
export const SUR_INVITATION = INSCRIPTIONS === "invitation";
export const INSCRIPTION_POSSIBLE = INSCRIPTIONS !== "fermees";
