/**
 * L'adresse publique de Lumia : liens envoyés par e-mail, invitations, sitemap, robots. URL_PUBLIQUE dans le
 * .env du serveur ; la valeur par défaut sert aussi au build (robots et sitemap sont figés à ce moment-là).
 */
export const URL_PUBLIQUE = process.env.URL_PUBLIQUE || "https://lumia.issa.madayev.mds-nantes.fr";
