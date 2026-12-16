/**
 * Au démarrage du serveur : la purge de 24 h des informations de santé restées sans réponse tourne
 * toutes les heures, DANS l'appli (même règle d'effacement des messages), y compris pour les personnes
 * qui ne reviennent pas. Effacée entre 24 h et 25 h : la promesse de la politique tient.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.LUMIA_SANS_PURGE === "1") return;
  const { purgerAttenteTous } = await import("./server/memoire");
  const { purgerInvitations } = await import("./server/invitations");
  const { purgerComptesInactifs } = await import("./server/auth");
  const { journal } = await import("./server/http");
  const purger = () => {
    purgerAttenteTous()
      .then((n) => { if (n) console.log(`[purge] ${n} information(s) de santé sans réponse effacée(s)`); })
      .catch((e) => console.error("[purge]", journal(e)));
    purgerInvitations()
      .then((n) => { if (n) console.log(`[purge] ${n} invitation(s) expirée(s) effacée(s)`); })
      .catch((e) => console.error("[purge] invitations", journal(e)));
    purgerComptesInactifs()
      .then((n) => { if (n) console.log(`[purge] ${n} compte(s) inactif(s) depuis 3 ans supprimé(s)`); })
      .catch((e) => console.error("[purge] comptes inactifs", journal(e)));
  };
  // Les rappels sur le téléphone, chaque minute (sans clés VAPID dans le .env, rien ne part).
  const { envoyerRappels } = await import("./server/push");
  const { calculerTrajets, envoyerDeparts } = await import("./server/trajets");
  const { lireBoitesDues } = await import("./server/mails");
  const { synthesesDuLundi } = await import("./server/synthese");
  setInterval(() => {
    envoyerRappels().catch((e) => console.error("[rappels]", journal(e)));
    // Les trajets d'abord (sans clé ORS_API_KEY, rien), puis les rappels « partez maintenant ».
    calculerTrajets().catch((e) => console.error("[trajets]", journal(e))).finally(() => envoyerDeparts().catch((e) => console.error("[departs]", journal(e))));
    // Les boîtes mail (2 par minute, chacune toutes les 30 min) et la synthèse du lundi matin.
    lireBoitesDues().catch((e) => console.error("[mails]", journal(e)));
    synthesesDuLundi().catch((e) => console.error("[synthese]", journal(e)));
  }, 60_000).unref();
  setTimeout(purger, 60_000).unref();
  setInterval(purger, 3_600_000).unref();
  console.log("[purge] santé sans réponse, invitations expirées et comptes inactifs : toutes les heures");
}
