/** Identité de l'éditeur et réglages de transparence, lus dans la configuration du serveur. */
export const editeur = () => ({
  nom: process.env.EDITEUR_NOM || "Issa Madayev",
  directeur: process.env.DIRECTEUR_PUBLICATION || "Issa Madayev",
  siren: process.env.EDITEUR_SIREN || "",
  adresse: process.env.EDITEUR_ADRESSE || "",
  contact: process.env.CONTACT_EMAIL || "",
  hebergeur: process.env.HEBERGEUR || "Infomaniak Network SA, Rue Eugène-Marziano 25, 1227 Les Acacias (GE), Suisse",
  // Écrit après « en » : « Serveur situé en Suisse ».
  paysServeur: process.env.PAYS_SERVEUR || "Suisse",
  // Pas de réglage « offre gratuite / payante » : pour un éditeur établi en Europe, les conditions de
  // Gemini appliquent à tout (quota gratuit compris) les règles d'usage des données de l'offre payante.
});
