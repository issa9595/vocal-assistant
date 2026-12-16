/**
 * La mémoire contre une VRAIE base Postgres jetable. Ne tourne que si LUMIA_TEST_DB=1 et DATABASE_URL.
 * Jamais sur la base de production : le lanceur crée un conteneur postgres neuf.
 * Lancer ce fichier SEUL (deux fichiers en parallèle se disputent la création du schéma).
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { q } from "@/server/db";
import { accuserReception, appliquer, citeDans, lier, lireProfil, QUESTION_ACCORD_SANTE, retirerAccordSante } from "@/server/memoire";
import { fichesDepuis, reponsesGardees } from "@/server/accueil";
import { MEMOIRE_VIDE, type Contradiction, type Memoire } from "@/server/gemini";
import { alerteActuelle, construire, lire } from "@/server/propositions";
import { transaction } from "@/server/db";
import { enregistrer } from "@/server/propositions";
import { depuisMural } from "@/lib/temps";

const actif = process.env.LUMIA_TEST_DB === "1" && !!process.env.DATABASE_URL;
const mem = (m: Partial<Memoire>): Memoire => ({ ...MEMOIRE_VIDE, ...m });
const fait = (texte: string, sante = false, genre: "fait" | "contrainte" | "habitude" | "personne" = "fait") => ({ genre, texte, citation: texte, sante });
const contra = (fiche: number, nature: "fait" | "demande", nouveau_texte: string, question = `Q ${nouveau_texte} ?`): Contradiction => ({ fiche, nature, nouveau_texte, citation: nouveau_texte, question });
const dire = async (m: Partial<Memoire>) => appliquer(u, mem(m), await lireProfil(u));

let u = "";
const fiches = () => q<{ texte: string; statut: string; sante: boolean }>("SELECT texte, statut, sante FROM fiches WHERE utilisateur = $1 ORDER BY cree, texte", [u]);
const nouveauCompte = async (prefixe = "essai") => (await q<{ id: string }>("INSERT INTO utilisateurs (email, prenom, mdp_hash) VALUES ($1,'Essai','x') RETURNING id", [`${prefixe}-${Date.now()}-${Math.random()}@example.com`]))[0].id;

describe.skipIf(!actif)("mémoire (vraie base)", () => {
  beforeEach(async () => { u = await nouveauCompte(); });
  afterAll(async () => { await q("DELETE FROM utilisateurs WHERE email LIKE 'essai-%@example.com'"); });

  it("retient un fait, et pas deux fois le même (casse et espaces ignorés)", async () => {
    const e = await dire({ retenir: [fait("Léa est sa sœur", false, "personne")] });
    expect([e.retenues, accuserReception(e)]).toEqual([1, "C'est noté, je m'en souviendrai."]);
    expect((await dire({ retenir: [fait("léa est sa  sœur", false, "personne")] })).retenues).toBe(0);
    expect(await fiches()).toEqual([{ texte: "Léa est sa sœur", statut: "active", sante: false }]);
  });

  it("mémoire rangée : le thème est gardé, la santé toujours en santé, le sommaire compte par thème", async () => {
    await q("UPDATE utilisateurs SET accord_sante = true WHERE id = $1", [u]);
    await dire({ retenir: [{ ...fait("Court le mardi soir", false, "habitude"), theme: "sport" }, { ...fait("Léa est sa sœur", false, "personne"), theme: "famille" }, { ...fait("Tom est son fils", false, "personne"), theme: "famille" }, { ...fait("Asthmatique", true), theme: "sport" }, fait("A un chat")] });
    const themes = (await lireProfil(u)).ia.fiches.map((f) => [f.texte, f.theme]);
    expect(themes).toEqual([["Court le mardi soir", "sport"], ["Léa est sa sœur", "famille"], ["Tom est son fils", "famille"], ["Asthmatique", "sante"], ["A un chat", "autre"]]);
    const sommaire = await q<{ theme: string; nb_fiches: number }>("SELECT theme, nb_fiches FROM v_sommaire WHERE utilisateur = $1 ORDER BY theme", [u]);
    expect(sommaire).toEqual([{ theme: "autre", nb_fiches: 1 }, { theme: "famille", nb_fiches: 2 }, { theme: "sante", nb_fiches: 1 }, { theme: "sport", nb_fiches: 1 }]);
  });

  it("alphabets non latins et emoji ne sont pas pris pour des doublons", async () => {
    await dire({ retenir: [fait("Proche : Анна"), fait("Proche : 王芳"), fait("Sport : 🏊"), fait("Sport : 🚴")] });
    expect((await fiches()).length).toBe(4);
  });

  it("deux messages simultanés avec le même fait : une seule fiche", async () => {
    const p = await lireProfil(u);
    await Promise.all([appliquer(u, mem({ retenir: [fait("Court le mardi")] }), p), appliquer(u, mem({ retenir: [fait("Court le mardi")] }), p)]);
    expect((await fiches()).length).toBe(1);
  });

  it("santé sans accord : en attente, question posée à chaque nouvelle information, jamais montrée au modèle", async () => {
    expect((await dire({ retenir: [fait("Allergique aux cacahuètes", true)] })).question).toBe(QUESTION_ACCORD_SANTE);
    expect((await dire({ retenir: [fait("Diabétique", true)] })).question).toBe(QUESTION_ACCORD_SANTE);
    expect((await fiches()).map((f) => f.statut)).toEqual(["attente_accord", "attente_accord"]);
    expect((await lireProfil(u)).ia.fiches).toEqual([]);
  });

  it("santé en attente depuis plus de 24 h : effacée", async () => {
    await dire({ retenir: [fait("Allergique aux noix", true)] });
    await q("UPDATE fiches SET cree = now() - interval '25 hours' WHERE utilisateur = $1", [u]);
    expect((await lireProfil(u)).ia.attenteAccord).toBe(false);
    expect(await fiches()).toEqual([]);
  });

  it("accord donné : les fiches en attente deviennent actives, sans doublon si le fait est répété", async () => {
    await dire({ retenir: [fait("Allergique aux cacahuètes", true)] });
    const e = await dire({ accord_sante: true, retenir: [fait("Allergique aux cacahuètes", true)] });
    expect(accuserReception(e)).toBe("Merci, c'est noté.");
    expect(await fiches()).toEqual([{ texte: "Allergique aux cacahuètes", statut: "active", sante: true }]);
  });

  it("accord refusé : rien n'est gardé, et Lumia ne prétend pas avoir retenu", async () => {
    await dire({ retenir: [fait("Allergique aux cacahuètes", true)] });
    await dire({ accord_sante: false });
    const e = await dire({ retenir: [fait("Asthmatique", true)] });
    expect(accuserReception(e)).toMatch(/je ne retiens pas les informations de santé/);
    await dire({ retenir: [fait("Court le mardi")] });
    expect(await fiches()).toEqual([{ texte: "Court le mardi", statut: "active", sante: false }]);
  });

  it("un « oui » sans question d'accord en attente ne vaut pas accord", async () => {
    await dire({ accord_sante: true });
    expect((await lireProfil(u)).ia.accordSante).toBeNull();
  });

  it("contradiction sur un fait : question, rien d'écrasé ; « nouveau » remplace en gardant l'historique", async () => {
    await dire({ retenir: [fait("Travaille le samedi", false, "habitude")] });
    expect((await dire({ contradictions: [contra(0, "fait", "Ne travaille plus le samedi", "Plus le samedi ?")] })).question).toBe("Plus le samedi ?");
    expect((await lireProfil(u)).ia.fiches.map((f) => f.texte)).toEqual(["Travaille le samedi"]);
    const e = await dire({ trancher: "nouveau" });
    expect(e.question).toBeNull();
    expect((await lireProfil(u)).ia.fiches.map((f) => f.texte)).toEqual(["Ne travaille plus le samedi"]);
    expect((await fiches()).find((f) => f.texte === "Travaille le samedi")?.statut).toBe("remplacee");
  });

  it("deux contradictions dans le même message : posées l'une après l'autre, aucune perdue", async () => {
    await dire({ retenir: [fait("Travaille le samedi"), fait("A un chat")] });
    expect((await dire({ contradictions: [contra(0, "fait", "Ne travaille plus le samedi", "Q1 ?"), contra(1, "fait", "N'a plus de chat", "Q2 ?")] })).question).toBe("Q1 ?");
    expect((await dire({ trancher: "nouveau" })).question).toBe("Q2 ?");
    expect((await dire({ trancher: "nouveau" })).question).toBeNull();
    expect((await lireProfil(u)).ia.fiches.map((f) => f.texte).sort()).toEqual(["N'a plus de chat", "Ne travaille plus le samedi"]);
  });

  it("« ancien » efface le fait nouveau, « les deux » garde les deux", async () => {
    await dire({ retenir: [fait("Court le mardi", false, "habitude")] });
    await dire({ contradictions: [contra(0, "fait", "Ne court plus")] });
    await dire({ trancher: "ancien" });
    expect((await fiches()).map((f) => [f.texte, f.statut])).toEqual([["Court le mardi", "active"]]);
    await dire({ contradictions: [contra(0, "fait", "Court aussi le jeudi")] });
    await dire({ trancher: "les_deux" });
    expect((await lireProfil(u)).ia.fiches.map((f) => f.texte).sort()).toEqual(["Court aussi le jeudi", "Court le mardi"]);
  });

  it("demande contre une fiche : notée, la question n'est pas répétée par la mémoire ; « nouveau » retire la fiche", async () => {
    await dire({ retenir: [fait("Allergique aux cacahuètes", false, "contrainte")] });
    expect((await dire({ contradictions: [contra(0, "demande", "Gâteau aux cacahuètes", "Vous êtes allergique ?")] })).question).toBeNull();
    expect((await lireProfil(u)).ia.conflit?.question).toBe("Vous êtes allergique ?");
    await dire({ trancher: "nouveau" });
    expect((await lireProfil(u)).ia.fiches).toEqual([]);
  });

  it("fiche disparue entre la lecture et l'écriture : ignorée, pas d'erreur (oubli + contradiction, messages simultanés)", async () => {
    await dire({ retenir: [fait("Court le mardi")] });
    const p = await lireProfil(u);
    await appliquer(u, mem({ oublier: [0] }), p);
    await expect(appliquer(u, mem({ contradictions: [contra(0, "fait", "Ne court plus")] }), p)).resolves.toBeTruthy();
    await expect(dire({ retenir: [fait("X")] })).resolves.toBeTruthy();
    expect(await q("SELECT 1 FROM conflits WHERE utilisateur = $1", [u])).toEqual([]);
  });

  it("oublier efface la fiche et ses anciennes versions, et seulement elles", async () => {
    await dire({ retenir: [fait("A"), fait("Travaille le samedi"), fait("C")] });
    await dire({ contradictions: [contra(1, "fait", "Ne travaille plus le samedi")] });
    await dire({ trancher: "nouveau" });
    const p = await lireProfil(u);
    const n = p.ia.fiches.findIndex((f) => f.texte === "Ne travaille plus le samedi");
    expect(accuserReception(await appliquer(u, mem({ oublier: [n] }), p))).toBe("C'est oublié.");
    expect((await fiches()).map((f) => f.texte)).toEqual(["A", "C"]);
  });

  it("oublier tout vide la mémoire entière (en attente, en conflit, remplacées comprises)", async () => {
    await dire({ retenir: [fait("Travaille le samedi"), fait("Diabétique", true)] });
    await dire({ contradictions: [contra(0, "fait", "Ne travaille plus le samedi")] });
    await dire({ oublier_tout: true });
    expect(await fiches()).toEqual([]);
    expect(await q("SELECT 1 FROM conflits WHERE utilisateur = $1", [u])).toEqual([]);
  });

  it("retirer l'accord santé efface les informations de santé", async () => {
    await dire({ retenir: [fait("Allergique", true)] });
    await dire({ accord_sante: true });
    await dire({ retenir: [fait("Court le mardi")] });
    expect(await retirerAccordSante(u)).toBe(1);
    expect((await fiches()).map((f) => f.texte)).toEqual(["Court le mardi"]);
    expect((await lireProfil(u)).ia.accordSante).toBe(false);
  });

  it("les fiches d'une personne ne sont jamais vues ni touchées par une autre", async () => {
    await dire({ retenir: [fait("Secret de A")] });
    const autre = await nouveauCompte();
    expect((await lireProfil(autre)).ia.fiches).toEqual([]);
    await appliquer(autre, mem({ oublier: [0], oublier_tout: false }), await lireProfil(autre));
    await appliquer(autre, mem({ oublier_tout: true }), await lireProfil(autre));
    expect(await fiches()).toHaveLength(1);
  });

  const message = (texte: string, auteur = "moi") => q("INSERT INTO messages (utilisateur, auteur, texte) VALUES ($1,$2,$3)", [u, auteur, texte]);
  const messages = async () => (await q<{ texte: string }>("SELECT texte FROM messages WHERE utilisateur = $1 ORDER BY cree", [u])).map((m) => m.texte);
  const coupee = async () => (await q<{ c: Date | null }>("SELECT memoire_coupee AS c FROM utilisateurs WHERE id = $1", [u]))[0].c;

  it("oublier efface aussi les messages où l'information figurait, et coupe l'historique relu", async () => {
    await message("Au fait, je suis allergique au kiwi.");
    await dire({ retenir: [{ genre: "contrainte", texte: "Allergique au kiwi", citation: "allergique au kiwi", sante: false }] });
    await message("J'ai le dentiste jeudi");
    expect(await coupee()).toBeNull();
    await dire({ oublier: [0] });
    expect(await messages()).toEqual(["J'ai le dentiste jeudi"]);
    expect(await coupee()).not.toBeNull();
  });

  it("retirer l'accord santé (page ou conversation) efface les messages de santé", async () => {
    await message("je suis diabétique depuis 2010");
    await dire({ retenir: [{ genre: "contrainte", texte: "Diabétique", citation: "je suis diabétique", sante: true }] });
    await dire({ accord_sante: true });
    expect((await fiches()).map((f) => f.statut)).toEqual(["active"]);
    const e = await dire({ accord_sante: false });
    expect(e.accord).toBe(false);
    expect(await fiches()).toEqual([]);
    expect(await messages()).toEqual([]);
    expect((await lireProfil(u)).ia.accordSante).toBe(false);
  });

  it("un « non » sans accord donné ni question en attente ne change rien", async () => {
    await dire({ accord_sante: false });
    expect((await lireProfil(u)).ia.accordSante).toBeNull();
  });

  it("santé en attente expirée : fiche ET message effacés", async () => {
    await message("je fais une dialyse le mardi");
    await dire({ retenir: [{ genre: "contrainte", texte: "Dialyse le mardi", citation: "je fais une dialyse le mardi", sante: true }] });
    // Le message d'origine précède la fiche : tous deux vieillissent ensemble.
    await q("UPDATE fiches SET cree = cree - interval '25 hours' WHERE utilisateur = $1", [u]);
    await q("UPDATE messages SET cree = cree - interval '25 hours' WHERE utilisateur = $1", [u]);
    await lireProfil(u);
    expect(await fiches()).toEqual([]);
    expect(await messages()).toEqual([]);
  });

  it("une fiche qui attend déjà une réponse ne reçoit pas une seconde contradiction", async () => {
    await dire({ retenir: [fait("Travaille du lundi au vendredi")] });
    await dire({ contradictions: [contra(0, "fait", "Ne travaille plus le vendredi", "Q1 ?")] });
    const e = await dire({ contradictions: [contra(0, "fait", "Travaille du lundi au jeudi", "Q1 bis ?")] });
    expect(e.question).toBeNull();
    expect((await q("SELECT question FROM conflits WHERE utilisateur = $1 AND statut = 'ouvert'", [u])).length).toBe(1);
  });

  const tous = () => q<{ texte: string; statut: string; sante: boolean; succ: string | null }>("SELECT f.texte, f.statut, f.sante, s.texte AS succ FROM fiches f LEFT JOIN fiches s ON s.id = f.remplacee_par WHERE f.utilisateur = $1 ORDER BY f.cree", [u]);
  const santeContra = (texte: string): Contradiction => ({ ...contra(0, "fait", texte), sante: true });

  it("santé arrivée par une contradiction : accord refusé, rien n'est gardé ni demandé", async () => {
    await q("UPDATE utilisateurs SET accord_sante = false WHERE id = $1", [u]);
    await dire({ retenir: [fait("Mange de tout")] });
    const e = await dire({ contradictions: [santeContra("Est devenu cœliaque")] });
    expect([e.question, e.refuseesSante]).toEqual([null, 1]);
    expect((await tous()).map((f) => f.texte)).toEqual(["Mange de tout"]);
    expect(await q("SELECT 1 FROM conflits WHERE utilisateur = $1", [u])).toEqual([]);
  });

  it("santé arrivée par une contradiction : accord jamais demandé, elle attend l'accord", async () => {
    await dire({ retenir: [fait("Mange de tout")] });
    const e = await dire({ contradictions: [santeContra("Est devenu cœliaque")] });
    expect(e.question).toBe(QUESTION_ACCORD_SANTE);
    expect((await tous()).map((f) => [f.texte, f.statut, f.sante])).toEqual([["Mange de tout", "active", false], ["Est devenu cœliaque", "attente_accord", true]]);
  });

  it("santé arrivée par une contradiction avec accord : marquée santé, et effacée au retrait", async () => {
    await q("UPDATE utilisateurs SET accord_sante = true WHERE id = $1", [u]);
    await dire({ retenir: [fait("Mange de tout")] });
    await dire({ contradictions: [santeContra("Est devenu cœliaque")] });
    await dire({ trancher: "nouveau" });
    expect((await lireProfil(u)).ia.fiches).toEqual([{ texte: "Est devenu cœliaque", genre: "fait", theme: "sante", sante: true }]);
    expect(await retirerAccordSante(u)).toBe(1);
    expect((await lireProfil(u)).ia.fiches).toEqual([]);
  });

  it("oublier une fiche qui a une contradiction ouverte emporte la fiche en conflit", async () => {
    await dire({ retenir: [fait("Travaille le samedi")] });
    await dire({ contradictions: [contra(0, "fait", "Ne travaille plus le samedi")] });
    await dire({ oublier: [0] });
    expect(await tous()).toEqual([]);
  });

  it("demande puis « nouveau » : la fiche s'efface, pas de fiche remplacée orpheline", async () => {
    await dire({ retenir: [fait("Pas disponible le samedi matin")] });
    await dire({ contradictions: [contra(0, "demande", "Coiffeur samedi 10h")] });
    await dire({ trancher: "nouveau" });
    expect(await tous()).toEqual([]);
  });

  it("« nouveau » vers une fiche identique déjà active : l'ancienne pointe sur elle, et l'oubli emporte toute la chaîne", async () => {
    await dire({ retenir: [fait("Travaille le samedi"), fait("Travaille le jeudi")] });
    await dire({ contradictions: [contra(0, "fait", "Travaille le jeudi")] });
    await dire({ trancher: "nouveau" });
    expect((await tous()).map((f) => [f.texte, f.statut, f.succ])).toEqual([["Travaille le samedi", "remplacee", "Travaille le jeudi"], ["Travaille le jeudi", "active", null]]);
    await dire({ oublier: [0] });
    expect(await tous()).toEqual([]);
  });

  it("deux réponses opposées en même temps : une seule s'applique, sans erreur", async () => {
    await dire({ retenir: [fait("Travaille le samedi")] });
    await dire({ contradictions: [contra(0, "fait", "Ne travaille plus le samedi")] });
    const p = await lireProfil(u);
    const r = await Promise.allSettled([appliquer(u, mem({ trancher: "nouveau" }), p), appliquer(u, mem({ trancher: "ancien" }), p)]);
    expect(r.map((x) => x.status)).toEqual(["fulfilled", "fulfilled"]);
    expect((await tous()).filter((f) => f.statut === "active").length).toBe(1);
    expect(await q("SELECT 1 FROM conflits WHERE utilisateur = $1 AND statut = 'ouvert'", [u])).toEqual([]);
  });

  it("retirer l'accord vide aussi la réponse santé gardée par le formulaire ; « oublie tout » vide tout le formulaire", async () => {
    await q("UPDATE utilisateurs SET accord_sante = true, accueil_reponses = $2 WHERE id = $1", [u, JSON.stringify({ horaires: "9 h", sante_accord: true, sante: "zorgmed" })]);
    await retirerAccordSante(u);
    const [a] = await q<{ r: { sante: string; sante_accord: boolean; horaires: string } }>("SELECT accueil_reponses AS r FROM utilisateurs WHERE id = $1", [u]);
    expect(a.r).toMatchObject({ horaires: "9 h", sante: "", sante_accord: false });
    await dire({ oublier_tout: true });
    expect((await q<{ r: unknown }>("SELECT accueil_reponses AS r FROM utilisateurs WHERE id = $1", [u]))[0].r).toBeNull();
  });

  it("deux rendez-vous en même temps : la proposition porte une alerte ; sans chevauchement, aucune", async () => {
    const d = depuisMural("2030-03-14T17:00")!, f = depuisMural("2030-03-14T18:00")!;
    await q("INSERT INTO evenements (utilisateur, titre, debut, fin) VALUES ($1,'Dentiste',$2,$3)", [u, d, f]);
    const maintenant = depuisMural("2030-03-11T10:00")!;
    const p = await construire(u, { genre: "ajout", titre: "Coiffeur", debut: "2030-03-14T17:30", duree_min: 60, reponse: "" }, maintenant);
    expect(p && "alerte" in p ? p.alerte : "").toMatch(/Attention : vous avez déjà « Dentiste » de 17 h à 18 h/);
    const libre = await construire(u, { genre: "ajout", titre: "Coiffeur", debut: "2030-03-14T18:00", duree_min: 60, reponse: "" }, maintenant);
    expect(libre && "alerte" in libre ? libre.alerte : undefined).toBeUndefined();
  });

  it("alerte de chevauchement : sur toute date, décrite avec la date quand l'évènement déborde, et recalculée à l'affichage", async () => {
    const maintenant = depuisMural("2030-03-01T10:00")!;
    await q("INSERT INTO evenements (utilisateur, titre, debut, fin) VALUES ($1,'Dentiste lointain',$2,$3), ($1,'Vacances',$4,$5)",
      [u, depuisMural("2030-03-20T17:00"), depuisMural("2030-03-20T18:00"), depuisMural("2030-04-06T08:00"), depuisMural("2030-04-09T20:00")]);
    const loin = await construire(u, { genre: "ajout", titre: "Coiffeur", debut: "2030-03-20T17:00", duree_min: 60, reponse: "" }, maintenant);
    expect(loin && "alerte" in loin ? loin.alerte : "").toMatch(/« Dentiste lointain » de 17 h à 18 h/);
    const vac = await construire(u, { genre: "ajout", titre: "Kiné", debut: "2030-04-07T10:00", duree_min: 60, reponse: "" }, maintenant);
    expect(vac && "alerte" in vac ? vac.alerte : "").toMatch(/« Vacances » du 6\s+avril 8 h au 9\s+avril 20 h/);
    const p = await transaction((c) => enregistrer(c, u, loin as Parameters<typeof enregistrer>[2]));
    expect(await alerteActuelle(u, (await lire(u, p.id))!)).toMatch(/Dentiste lointain/);
    await q("DELETE FROM evenements WHERE utilisateur = $1 AND titre = 'Dentiste lointain'", [u]);
    expect(await alerteActuelle(u, (await lire(u, p.id))!)).toBeUndefined();
  });

  const actives = async () => (await lireProfil(u)).ia.fiches.map((f) => f.texte).sort();
  const reponses = async () => (await q<{ r: Record<string, unknown> | null }>("SELECT accueil_reponses AS r FROM utilisateurs WHERE id = $1", [u]))[0].r;
  const formulaire = async (corps: Record<string, unknown>) => {
    // Le même enchaînement que POST /api/profil (sans la session HTTP).
    const { fichesDepuis: fd, reponsesGardees: rg } = await import("@/server/accueil");
    const { supprimer, insererFiche } = await import("@/server/memoire");
    await transaction(async (c) => {
      await supprimer(c, u, "origine = 'accueil'", [], false);
      await c.query("UPDATE utilisateurs SET accueil_reponses = $2 WHERE id = $1", [u, JSON.stringify(rg(corps))]);
      for (const f of fd(corps)) await insererFiche(c, u, { ...f, statut: "active", origine: "accueil" });
    });
  };

  // La vraie fonction de POST /api/profil.
  const formulaireRoute = async (corps: Record<string, unknown>) => (await import("@/server/formulaire")).enregistrerFormulaire(u, corps);

  it("G : oublier une fiche n'emporte pas celle qu'une contradiction tranchée « les deux » a confirmée", async () => {
    await dire({ retenir: [fait("Court le mardi soir")] });
    await dire({ contradictions: [contra(0, "fait", "Nage le mardi soir")] });
    await dire({ trancher: "les_deux" });
    const p = await lireProfil(u);
    await appliquer(u, mem({ oublier: [p.ia.fiches.findIndex((f) => f.texte === "Court le mardi soir")] }), p);
    expect(await actives()).toEqual(["Nage le mardi soir"]);
  });

  it("H : renvoyer le formulaire sans rien changer garde ce qui a été dit en parlant", async () => {
    await formulaire({ proches: "Léa, ma sœur" });
    await dire({ contradictions: [contra(0, "fait", "Léa est aussi sa collègue")] });
    await dire({ trancher: "les_deux" });
    await formulaire({ proches: "Léa, ma sœur" });
    expect(await actives()).toEqual(["Léa est aussi sa collègue", "Proche : Léa, ma sœur"]);
  });

  it("C : une réponse du formulaire corrigée en parlant ne revient pas par un renvoi du formulaire", async () => {
    await formulaire({ horaires: "du lundi au vendredi, 9 h à 17 h" });
    await dire({ contradictions: [contra(0, "fait", "Travaille de 8 h à 16 h")] });
    await dire({ trancher: "nouveau" });
    expect((await reponses())?.horaires).toBe("");
    await formulaire({ ...(await reponses()), lever: "07:00" });
    expect(await actives()).toEqual(["Se lève vers 7 h", "Travaille de 8 h à 16 h"]);
  });

  it("D : « oublie » retire aussi l'information des réponses gardées du formulaire (santé comprise)", async () => {
    await q("UPDATE utilisateurs SET accord_sante = true WHERE id = $1", [u]);
    await formulaire({ horaires: "9 h à 18 h", proches: "Léa, ma sœur\nTom, mon fils", sante_accord: true, sante: "Diabète de type 1" });
    const p = await lireProfil(u);
    const n = (t: string) => p.ia.fiches.findIndex((f) => f.texte === t);
    await appliquer(u, mem({ oublier: [n("Santé : Diabète de type 1"), n("Proche : Léa, ma sœur")] }), p);
    expect(await reponses()).toMatchObject({ horaires: "9 h à 18 h", proches: "Tom, mon fils", sante: "", sante_accord: false });
    await formulaire((await reponses())!);
    expect(await actives()).toEqual(["Horaires de travail ou d'études : 9 h à 18 h", "Proche : Tom, mon fils"]);
  });

  it("B2 : l'ancienne version d'une fiche part avec elle (retrait de l'accord sur une santé qui avait remplacé une fiche)", async () => {
    await q("UPDATE utilisateurs SET accord_sante = true WHERE id = $1", [u]);
    await dire({ retenir: [fait("Mange de tout")] });
    await dire({ contradictions: [{ ...contra(0, "fait", "Est devenu cœliaque"), sante: true }] });
    await dire({ trancher: "nouveau" });
    await retirerAccordSante(u);
    expect(await fiches()).toEqual([]);
  });

  it("D1 : demande puis « nouveau » sur une contrainte du formulaire : elle ne revient pas au renvoi", async () => {
    await formulaire({ indisponible: "le mercredi après-midi" });
    await dire({ contradictions: [contra(0, "demande", "Tennis mercredi 15h")] });
    await dire({ trancher: "nouveau" });
    expect((await reponses())?.indisponible).toBe("");
    await formulaire({ ...(await reponses()), lever: "07:00" });
    expect(await actives()).toEqual(["Se lève vers 7 h"]);
  });

  it("M1 : oublier un proche retire aussi ses doublons de casse des réponses du formulaire", async () => {
    await formulaire({ proches: "Léa\nLéa Martin\nléa" });
    const p = await lireProfil(u);
    await appliquer(u, mem({ oublier: [p.ia.fiches.findIndex((f) => f.texte === "Proche : Léa")] }), p);
    expect((await reponses())?.proches).toBe("Léa Martin");
  });

  it("formulaire envoyé sans aucun choix santé : la santé du formulaire reste telle quelle", async () => {
    await q("UPDATE utilisateurs SET accord_sante = true WHERE id = $1", [u]);
    await formulaireRoute({ horaires: "9 h", sante_accord: true, sante: "Asthme léger" });
    await formulaireRoute({ horaires: "9 h - 17 h" });
    expect((await fiches()).map((f) => f.texte).sort()).toEqual(["Horaires de travail ou d'études : 9 h - 17 h", "Santé : Asthme léger"]);
    expect(await reponses()).toMatchObject({ horaires: "9 h - 17 h", sante: "Asthme léger", sante_accord: true });
  });

  it("P16-M5 : renvoyer le formulaire sans changement garde la contradiction en cours", async () => {
    await formulaireRoute({ horaires: "9 h à 17 h", sante_accord: false });
    await dire({ contradictions: [contra(0, "fait", "Travaille de 10 h à 19 h")] });
    await formulaireRoute({ horaires: "9 h à 17 h", lever: "07:00", sante_accord: false });
    expect((await q("SELECT 1 FROM conflits WHERE utilisateur = $1 AND statut = 'ouvert'", [u])).length).toBe(1);
  });

  it("P16-M6 : préciser la santé du formulaire garde la conversation ; la retirer l'efface", async () => {
    await q("UPDATE utilisateurs SET accord_sante = true WHERE id = $1", [u]);
    await formulaireRoute({ sante_accord: true, sante: "asthme" });
    await message("Je fais de l'asthme quand il fait froid");
    await formulaireRoute({ sante_accord: true, sante: "asthme sévère" });
    expect(await messages()).toEqual(["Je fais de l'asthme quand il fait froid"]);
    expect((await fiches()).map((f) => f.texte)).toEqual(["Santé : asthme sévère"]);
  });

  it("P16-M7 : une étape corrigée sur un rendez-vous déclenche l'alerte", async () => {
    await q("INSERT INTO evenements (utilisateur, titre, debut, fin) VALUES ($1,'Dentiste',$2,$3)", [u, depuisMural("2030-03-20T16:00"), depuisMural("2030-03-20T17:00")]);
    const p = { id: "x", genre: "plan" as const, titre: "Rapport", statut: "proposee", cree: "", contenu: {
      echeance: { titre: "Rapport", debut: depuisMural("2030-03-22T10:00")!.toISOString(), fin: depuisMural("2030-03-22T11:00")!.toISOString() },
      etapes: [{ titre: "Rédiger", duree_min: 60, place: true, debut: depuisMural("2030-03-20T16:00")!.toISOString(), fin: depuisMural("2030-03-20T17:00")!.toISOString() }] } };
    expect(await alerteActuelle(u, p as Parameters<typeof alerteActuelle>[1])).toMatch(/« Dentiste » de 16 h à 17 h/);
  });

  it("P17-M1 : mémoire pleine, une réponse modifiée du formulaire remplace bien l'ancienne", async () => {
    await formulaireRoute({ horaires: "9 h à 17 h", proches: "Léa", contraintes: "Piscine le lundi", sante_accord: false });
    await q(`INSERT INTO fiches (utilisateur, genre, texte, cle) SELECT $1, 'fait', 'Fait ' || g, 'k' || g FROM generate_series(1, 397) g`, [u]);
    await formulaireRoute({ horaires: "9 h à 17 h", proches: "Léa", contraintes: "Piscine le mardi", sante_accord: false });
    expect((await fiches()).map((f) => f.texte).filter((t) => !t.startsWith("Fait "))).toContain("Contrainte fixe : Piscine le mardi");
  });

  it("P18-I1 : un accord retiré pendant que le modèle réfléchit est respecté", async () => {
    await q("UPDATE utilisateurs SET accord_sante = true WHERE id = $1", [u]);
    const p = await lireProfil(u);
    await retirerAccordSante(u);
    await appliquer(u, mem({ retenir: [fait("Diabétique de type 1", true)] }), p);
    expect(await fiches()).toEqual([]);
  });

  it("P18-M4 : une contradiction au texte identique à la fiche est ignorée", async () => {
    await dire({ retenir: [fait("Travaille le lundi")] });
    await dire({ contradictions: [contra(0, "fait", "travaille le LUNDI")] });
    expect(await q("SELECT 1 FROM conflits WHERE utilisateur = $1", [u])).toEqual([]);
    expect(await actives()).toEqual(["Travaille le lundi"]);
  });

  it("P18-M3/M5/M6 : opérations simultanées sur une même personne, sans verrou croisé ni orpheline", async () => {
    for (let i = 0; i < 10; i++) {
      await q("DELETE FROM fiches WHERE utilisateur = $1", [u]);
      await formulaireRoute({ horaires: "8 h 16 h", sante_accord: false });
      await dire({ retenir: [fait("Court le mardi")] });
      const p = await lireProfil(u);
      const i0 = p.ia.fiches.findIndex((f) => f.texte === "Court le mardi");
      await Promise.all([
        appliquer(u, mem({ oublier: [i0] }), p),
        appliquer(u, mem({ contradictions: [contra(i0, "fait", "Court le mercredi")] }), p),
        formulaireRoute({ horaires: "9 h 17 h", sante_accord: false }),
      ]);
      expect(await q("SELECT 1 FROM fiches f WHERE utilisateur = $1 AND statut = 'en_conflit' AND NOT EXISTS (SELECT 1 FROM conflits k WHERE k.nouvelle = f.id AND k.statut = 'ouvert')", [u])).toEqual([]);
    }
  });

  it("P18-M7 : mémoire pleine, le formulaire le signale", async () => {
    await q(`INSERT INTO fiches (utilisateur, genre, texte, cle) SELECT $1, 'fait', 'Fait ' || g, 'k' || g FROM generate_series(1, 400) g`, [u]);
    expect(await formulaireRoute({ horaires: "9 h", sante_accord: false })).toEqual({ creees: 0, plein: true });
  });

  // Les messages liés : celui de la personne (source) et la réponse de Lumia qui redit la fiche.
  const dit = async (texte: string, m: Partial<Memoire>) => {
    const [s] = await q<{ id: string }>("INSERT INTO messages (utilisateur, auteur, texte) VALUES ($1,'moi',$2) RETURNING id", [u, texte]);
    return appliquer(u, mem(m), await lireProfil(u), s.id);
  };
  const repond = async (texte: string, e: { fiches: string[] }) => {
    const [r] = await q<{ id: string }>("INSERT INTO messages (utilisateur, auteur, texte) VALUES ($1,'lumia',$2) RETURNING id", [u, texte]);
    await transaction((c) => lier(c, u, r.id, e.fiches));
  };

  it("LIENS : oublier efface les messages liés à la fiche, et seulement eux (aucune devinette par mots)", async () => {
    await message("Prévois un déjeuner léger jeudi");
    await message("Ajoute un rendez-vous jeudi dans l'après-midi");
    await message("Envoie un message à Paul dimanche");
    await repond("Noté : vous dansez le jeudi soir.", await dit("Je fais de la danse le jeudi soir", { retenir: [fait("Fait de la danse le jeudi soir")] }));
    await repond("C'est noté.", await dit("Je vais à la messe le dimanche", { retenir: [fait("Va à la messe le dimanche")] }));
    await dit("Oublie tout", { oublier_tout: true });
    expect(await messages()).toEqual(["Prévois un déjeuner léger jeudi", "Ajoute un rendez-vous jeudi dans l'après-midi", "Envoie un message à Paul dimanche", "Oublie tout"]);
  });

  it("LIENS : une fiche redite plus tard est liée à ce nouveau message aussi ; l'ordre « oublie X » part avec X", async () => {
    await repond("Je retiens que Léa est votre sœur.", await dit("Léa est ma sœur", { retenir: [fait("Léa est sa sœur")] }));
    await repond("Oui, Léa, votre sœur.", await dit("Tu te souviens, Léa ma sœur ?", { retenir: [fait("Léa est sa sœur")] }));
    await message("Ajoute le garage mardi");
    const p = await lireProfil(u);
    await dit("Oublie que Léa est ma sœur", { oublier: [p.ia.fiches.findIndex((f) => f.texte === "Léa est sa sœur")] });
    expect(await messages()).toEqual(["Ajoute le garage mardi"]);
  });

  it("LIENS santé : le retrait de l'accord efface les messages liés aux fiches de santé, pas ceux qui partagent un mot", async () => {
    await q("UPDATE utilisateurs SET accord_sante = true WHERE id = $1", [u]);
    await formulaireRoute({ horaires: "9 h", sante_accord: true, sante: "Asthme sévère" });
    await repond("Je tiens compte de votre asthme : footing décalé à 18 h.", await dit("Avec mon asthme je ne peux pas courir le matin", { retenir: [fait("Asthmatique, ne court pas le matin", true)] }));
    await repond("Noté, votre mal de dos.", await dit("J'ai mal au dos", { retenir: [fait("Mal au dos", true)] }));
    await message("Pas mal, garde ce créneau");
    await message("Ajoute dentiste jeudi à 17h");
    await formulaireRoute({ horaires: "9 h", sante_accord: false, sante: "" });
    expect(await messages()).toEqual(["Pas mal, garde ce créneau", "Ajoute dentiste jeudi à 17h"]);
    expect(await fiches()).toEqual([{ texte: "Horaires de travail ou d'études : 9 h", statut: "active", sante: false }]);
    const [x] = await q<{ coupee: Date | null; accord: boolean | null }>("SELECT memoire_coupee AS coupee, accord_sante AS accord FROM utilisateurs WHERE id = $1", [u]);
    expect(x.coupee).not.toBeNull();
    expect(x.accord).toBe(false);
  });

  it("LIENS santé : vider le champ santé retire la fiche du formulaire ; le renvoyer tel quel ne touche à rien", async () => {
    await q("UPDATE utilisateurs SET accord_sante = true WHERE id = $1", [u]);
    await formulaireRoute({ sante_accord: true, sante: "Asthme" });
    await message("Je tiens compte de votre asthme.", "lumia");
    await formulaireRoute({ horaires: "8 h", sante_accord: true, sante: "Asthme" });
    expect((await fiches()).map((f) => f.texte)).toContain("Santé : Asthme");
    await formulaireRoute({ horaires: "8 h", sante_accord: true, sante: "" });
    expect((await fiches()).map((f) => f.texte)).toEqual(["Horaires de travail ou d'études : 8 h"]);
  });

  it("LIENS santé : la purge de 24 h efface la fiche en attente et ses messages liés, même sans retour de la personne", async () => {
    await q("UPDATE utilisateurs SET accord_sante = NULL WHERE id = $1", [u]);
    await repond("C'est une information de santé : je la retiens ?", await dit("J’ai du diabète, retiens-le", { retenir: [fait("Diabétique de type 1", true)] }));
    await message("Ajoute dentiste jeudi");
    await q("UPDATE fiches SET cree = now() - interval '25 hours' WHERE utilisateur = $1", [u]);
    expect(await (await import("@/server/memoire")).purgerAttenteTous()).toBe(1);
    expect(await messages()).toEqual(["Ajoute dentiste jeudi"]);
  });

  it("LIENS santé : une santé dite après un refus d'accord ne reste pas dans la conversation", async () => {
    await q("UPDATE utilisateurs SET accord_sante = false WHERE id = $1", [u]);
    await message("Ajoute dentiste jeudi");
    await dit("je suis séropositif, pense à mon traitement", { retenir: [{ ...fait("Est séropositif", true), citation: "je suis séropositif" }] });
    expect(await messages()).toEqual(["Ajoute dentiste jeudi"]);
    expect(await fiches()).toEqual([]);
    const [x] = await q<{ coupee: Date | null }>("SELECT memoire_coupee AS coupee FROM utilisateurs WHERE id = $1", [u]);
    expect(x.coupee).not.toBeNull();
  });

  it("LIENS : une fiche d'avant les liens part encore avec le message qui contient sa citation exacte", async () => {
    await q("UPDATE utilisateurs SET accord_sante = true WHERE id = $1", [u]);
    await message("Au fait, je suis allergique au kiwi.");
    await q("INSERT INTO fiches (utilisateur, genre, texte, citation, sante, cle) VALUES ($1,'contrainte','Allergique au kiwi','allergique au kiwi',true,'k')", [u]);
    await message("Un kiwi au dessert ?");
    await retirerAccordSante(u);
    expect(await messages()).toEqual(["Un kiwi au dessert ?"]);
  });

  it("P24-I1 : « oublie X » sur une fiche d'avant les liens emporte aussi son message d'origine (citation exacte)", async () => {
    await message("Ma fille Jeanne a la mucoviscidose");
    await q("INSERT INTO fiches (utilisateur, genre, texte, citation, cle) VALUES ($1,'personne','Sa fille Jeanne','ma fille jeanne','sa fille jeanne')", [u]);
    await message("Ajoute le garage mardi");
    await dit("Rappel : ma fille Jeanne vient samedi", { retenir: [fait("Sa fille Jeanne")] });
    const p = await lireProfil(u);
    expect(p.ia.fiches.filter((f) => f.texte === "Sa fille Jeanne")).toHaveLength(1);
    await dit("Oublie ma fille Jeanne", { oublier: [p.ia.fiches.findIndex((f) => f.texte === "Sa fille Jeanne")] });
    expect(await messages()).toEqual(["Ajoute le garage mardi"]);
  });

  it("P24-M2 : « les deux » vers une fiche jumelle garde le lien du message de la contradiction", async () => {
    await dit("Je cours le mardi", { retenir: [fait("Court le mardi")] });
    await dit("Je cours le jeudi", { retenir: [fait("Court le jeudi")] });
    const p = await lireProfil(u);
    await dit("En fait je cours le jeudi, pas le mardi", { contradictions: [contra(p.ia.fiches.findIndex((f) => f.texte === "Court le mardi"), "fait", "Court le jeudi")] });
    await dire({ trancher: "les_deux" });
    const p2 = await lireProfil(u);
    await dit("Oublie le jeudi", { oublier: [p2.ia.fiches.findIndex((f) => f.texte === "Court le jeudi")] });
    expect(await messages()).not.toContain("En fait je cours le jeudi, pas le mardi");
  });

  it("P25-I1 : une citation courte n'emporte que le message d'origine, pas tout ce qui la contient", async () => {
    await message("Dîner chez ma sœur samedi soir");
    await repond("C'est noté, Léa est votre sœur.", await dit("Léa c'est ma sœur", { retenir: [{ ...fait("Léa est sa sœur"), citation: "ma sœur" }] }));
    await message("Prévois le cadeau de ma sœur pour dimanche");
    const p = await lireProfil(u);
    await dire({ oublier: [p.ia.fiches.findIndex((f) => f.texte === "Léa est sa sœur")] });
    expect(await messages()).toEqual(["Dîner chez ma sœur samedi soir", "Prévois le cadeau de ma sœur pour dimanche"]);
  });

  it("P26-I1 : « oui » puis « non » d'un autre onglet sur un profil périmé : plus aucune santé active", async () => {
    await q("UPDATE utilisateurs SET accord_sante = NULL WHERE id = $1", [u]);
    await dit("Je suis asthmatique", { retenir: [fait("Asthmatique", true)] });
    const p = await lireProfil(u);
    await appliquer(u, mem({ accord_sante: true }), p);
    await appliquer(u, mem({ accord_sante: false }), p);
    expect(await fiches()).toEqual([]);
  });

  it("P26-M2 : le message d'origine est le dernier avant la fiche, ou aucun", async () => {
    await message("Dîner chez ma sœur samedi soir");
    await dit("J'ai une sœur qui s'appelle Léa", { retenir: [{ ...fait("Sœur : Léa"), citation: "ma sœur" }] });
    await q("DELETE FROM traces");
    const p = await lireProfil(u);
    await dire({ oublier: [p.ia.fiches.findIndex((f) => f.texte === "Sœur : Léa")] });
    expect(await messages()).toContain("Dîner chez ma sœur samedi soir");
  });

  it("P27-I1 : « oublie tout » est un effacement qui coupe aussi la relecture de la réponse", async () => {
    const e = await dit("Oublie tout", { oublier_tout: true });
    expect(e.santeEffacee).toBe(true);
  });

  it("supprimer le compte efface les fiches et les contradictions", async () => {
    await dire({ retenir: [fait("Court le mardi")] });
    await dire({ contradictions: [contra(0, "demande", "x")] });
    await q("DELETE FROM utilisateurs WHERE id = $1", [u]);
    expect(await q("SELECT 1 FROM fiches WHERE utilisateur = $1 UNION ALL SELECT 1 FROM conflits WHERE utilisateur = $1", [u])).toEqual([]);
  });
});

describe("citeDans (repli pour une fiche sans lien, créée avant les liens)", () => {
  it.each([
    ["Au fait, je suis allergique au kiwi.", "allergique au kiwi", true],
    ["Je suis ALLERGIQUE au Kiwi !", "allergique au kiwi", true],
    ["J’ai du diabète, retiens-le", "j'ai du diabète", true],
    ["Un kiwi au dessert", "allergique au kiwi", false],
    ["Un déjeuner léger jeudi", "asthme léger", false],
  ])("« %s » contient « %s » : %s", (m, cite, attendu) => expect(citeDans(m, cite)).toBe(attendu));
});

describe("formulaire d'accueil → fiches", () => {
  it("chaque réponse devient une fiche, les vides ne créent rien", () => {
    expect(fichesDepuis({ horaires: " 9 h à 18 h ", lever: "07:00", coucher: "23:30", proches: "Léa, ma sœur ; Tom, mon fils", indisponible: "" })).toEqual([
      { genre: "habitude", theme: "travail", texte: "Horaires de travail ou d'études : 9 h à 18 h", sante: false },
      { genre: "habitude", theme: "habitudes", texte: "Se lève vers 7 h et se couche vers 23 h 30", sante: false },
      { genre: "personne", theme: "famille", texte: "Proche : Léa, ma sœur", sante: false },
      { genre: "personne", theme: "famille", texte: "Proche : Tom, mon fils", sante: false },
    ]);
  });
  it("un proche par ligne aussi", () => expect(fichesDepuis({ proches: "李明\nLéa, ma sœur\n\nTom" }).map((f) => f.texte)).toEqual(["Proche : 李明", "Proche : Léa, ma sœur", "Proche : Tom"]));
  it("la santé n'est retenue qu'avec la case cochée", () => {
    expect(fichesDepuis({ sante: "allergique aux cacahuètes" })).toEqual([]);
    expect(fichesDepuis({ sante_accord: true, sante: "allergique aux cacahuètes" })).toEqual([{ genre: "contrainte", theme: "sante", texte: "Santé : allergique aux cacahuètes", sante: true }]);
  });
  it("une heure mal formée est ignorée", () => expect(fichesDepuis({ lever: "25:00" })).toEqual([]));
  it("réponses gardées pour le préremplissage : la santé seulement avec la case cochée", () => {
    expect(reponsesGardees({ horaires: " 9 h ", sante: "noix" })).toMatchObject({ horaires: "9 h", sante_accord: false, sante: "" });
    expect(reponsesGardees({ sante_accord: true, sante: "noix", proches: "Léa\nTom" })).toMatchObject({ sante_accord: true, sante: "noix", proches: "Léa\nTom" });
  });
  it("un champ qui n'est pas du texte est ignoré", () =>
    expect(fichesDepuis({ horaires: { a: 1 } as unknown as string, proches: ["x", "y"] as unknown as string })).toEqual([]));
});
