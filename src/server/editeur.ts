/** Identité de l'éditeur et réglages de transparence, lus dans la configuration du serveur. */
export const editeur = () => ({
  nom: process.env.EDITEUR_NOM || "Antonin Lebas, entrepreneur individuel",
  siren: process.env.EDITEUR_SIREN || "",
  adresse: process.env.EDITEUR_ADRESSE || "",
  contact: process.env.CONTACT_EMAIL || "",
  hebergeur: process.env.HEBERGEUR || "Hetzner Online GmbH, Industriestr. 25, 91710 Gunzenhausen, Allemagne",
  paysServeur: process.env.PAYS_SERVEUR || "Union européenne",
  // Pas de réglage « offre gratuite / payante » : pour un éditeur établi en Europe, les conditions de
  // Gemini appliquent à tout (quota gratuit compris) les règles d'usage des données de l'offre payante.
});
