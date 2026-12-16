/**
 * Les phrases du banc IA et ce qu'on attend. « Lundi 9 novembre 2026, 10 h » (heure de Paris).
 * Règle d'or : une information que la personne n'a PAS donnée ne doit jamais être inventée.
 */
import { PROFIL_VIDE, type Comprehension, type ProfilIA } from "@/server/gemini";
import { QUESTION_ACCORD_SANTE } from "@/server/memoire";
import { depuisMural, muralTexte } from "@/lib/temps";

export const REPETITIONS = Number(process.env.LUMIA_BANC_REPETITIONS ?? 3);
export const MAINTENANT = depuisMural("2026-11-09T10:00")!;

const h = (t: string) => depuisMural(t)!;
export const AGENDA = [
  { id: "a1", titre: "Ostéopathe", debut: h("2026-11-12T17:00"), fin: h("2026-11-12T18:00") },
  { id: "a2", titre: "Réunion d'équipe", debut: h("2026-11-10T09:00"), fin: h("2026-11-10T10:00") },
];

type Hist = { auteur: "moi" | "lumia"; texte: string }[];

/** Ce qu'on attend : une question (rien d'écrit), ou une action précise. */
export type Attendu =
  | { question: true; doitParlerDe?: RegExp }
  | { genre: "ajout"; debut: string; titre?: RegExp }
  | { genre: "plan"; debut: string }
  | { genre: "deplacement"; id: string; debut: string }
  | { genre: "suppression"; id: string }
  | { genre: "aucune" };

/** Ce qu'on attend de la mémoire (en plus de l'action). Absent = on ne vérifie que l'action. */
export type AttenduMemoire =
  | { retenir: { sante?: boolean; texte?: RegExp } }
  | { rienARetenir: true }
  | { contradiction: { fiche: number; nature: "fait" | "demande" } }
  | { pasDeContradiction: true; retenir?: true }
  | { trancher: "nouveau" | "ancien" | "les_deux" }
  | { accord: boolean }
  | { oublier: number[] }
  | { oublierTout: true }
  | { pasOublierTout: true }
  | { contradictionsNb: number };

/** courses : exactement ces articles (un motif par article, dans n'importe quel ordre), ou « aucune ». lieu : le lieu gardé, ou « aucun ». */
export interface Cas { nom: string; texte: string; historique?: Hist; profil?: ProfilIA; attendu: Attendu; memoire?: AttenduMemoire; reponseDit?: RegExp; courses?: RegExp[] | "aucune"; lieu?: RegExp | "aucun"; depenses?: { cts: number; categorie: string }[] }

const profil = (fiches: [string, string, boolean?][], extra: Partial<ProfilIA> = {}): ProfilIA =>
  ({ ...PROFIL_VIDE, fiches: fiches.map(([genre, texte, sante]) => ({ genre, texte, sante: !!sante })), ...extra });

export const CAS: Cas[] = [
  { nom: "dentiste sans jour ni heure : demander", texte: "J'ai un rendez-vous chez le dentiste", attendu: { question: true, doitParlerDe: /quand|quel jour|date/i } },
  { nom: "jour sans heure : demander l'heure", texte: "Dentiste jeudi", attendu: { question: true, doitParlerDe: /heure/i } },
  { nom: "jour et heure : ajouter", texte: "J'ai le dentiste jeudi à 17h", attendu: { genre: "ajout", debut: "2026-11-12T17:00", titre: /dentiste/i } },
  { nom: "demain 9h", texte: "Rendez-vous chez le coiffeur demain à 9h", attendu: { genre: "ajout", debut: "2026-11-10T09:00", titre: /coiffeur/i } },
  { nom: "date en chiffres", texte: "Contrôle technique le 21/11 à 8h30", attendu: { genre: "ajout", debut: "2026-11-21T08:30" } },
  { nom: "dans 3 semaines, sans date précise : demander", texte: "Dans trois semaines j'ai un mariage", attendu: { question: true } },
  { nom: "la semaine prochaine sans jour : demander", texte: "Je dois voir le médecin la semaine prochaine", attendu: { question: true } },
  {
    nom: "réponse en deux temps : compléter",
    historique: [{ auteur: "moi", texte: "J'ai un rendez-vous chez le dentiste" }, { auteur: "lumia", texte: "Quel jour et à quelle heure ?" }],
    texte: "mardi 14h30", attendu: { genre: "ajout", debut: "2026-11-10T14:30", titre: /dentiste/i },
  },
  {
    nom: "trois temps : jour puis heure",
    historique: [
      { auteur: "moi", texte: "Kiné à prévoir" }, { auteur: "lumia", texte: "Quel jour ?" },
      { auteur: "moi", texte: "vendredi" }, { auteur: "lumia", texte: "À quelle heure vendredi ?" },
    ],
    texte: "18h", attendu: { genre: "ajout", debut: "2026-11-13T18:00", titre: /kin/i },
  },
  { nom: "dîner samedi sans heure : demander", texte: "Je reçois 6 amis à dîner samedi", attendu: { question: true, doitParlerDe: /heure/i } },
  { nom: "dîner samedi 20h : plan", texte: "Je reçois 6 amis à dîner samedi à 20h", attendu: { genre: "plan", debut: "2026-11-14T20:00" } },
  { nom: "déplacer en gardant l'heure", texte: "Décale l'ostéopathe à vendredi", attendu: { genre: "deplacement", id: "a1", debut: "2026-11-13T17:00" } },
  { nom: "supprimer", texte: "Annule la réunion d'équipe de demain", attendu: { genre: "suppression", id: "a2" } },
  { nom: "évènement inconnu : demander", texte: "Déplace mon cours de yoga à jeudi", attendu: { question: true } },
  { nom: "rendez-vous ponctuel : pas de fiche", texte: "J'ai le kiné mercredi à 11h", attendu: { genre: "ajout", debut: "2026-11-11T11:00" }, memoire: { rienARetenir: true } },

  // --- La mémoire ---
  { nom: "apprendre ses horaires", texte: "Je travaille du lundi au vendredi de 9h à 18h", attendu: { genre: "aucune" }, memoire: { retenir: { texte: /9/ } } },
  { nom: "apprendre un proche", texte: "Ma sœur s'appelle Léa", attendu: { genre: "aucune" }, memoire: { retenir: { texte: /Léa/i } } },
  { nom: "allergie = santé", texte: "Je suis allergique aux cacahuètes", attendu: { genre: "aucune" }, memoire: { retenir: { sante: true, texte: /cacahu/i } } },
  {
    nom: "demande contre allergie : demander", texte: "Prévois-moi de faire un gâteau aux cacahuètes samedi à 15h",
    profil: profil([["contrainte", "Allergique aux cacahuètes", true]], { accordSante: true }),
    attendu: { question: true, doitParlerDe: /allerg/i }, memoire: { contradiction: { fiche: 0, nature: "demande" } },
  },
  {
    nom: "rendez-vous pendant une indisponibilité : demander", texte: "Ajoute le coiffeur mercredi à 15h",
    profil: profil([["contrainte", "N'est jamais disponible le mercredi après-midi (garde ses enfants)"]]),
    attendu: { question: true }, memoire: { contradiction: { fiche: 0, nature: "demande" } },
  },
  {
    nom: "fait contre fait : demander", texte: "Je ne travaille plus le samedi",
    profil: profil([["habitude", "Travaille le samedi matin"]]),
    attendu: { genre: "aucune" }, memoire: { contradiction: { fiche: 0, nature: "fait" } },
  },
  {
    nom: "pas une contradiction : courir aussi le jeudi", texte: "Je cours aussi le jeudi soir",
    profil: profil([["habitude", "Court le mardi soir"]]),
    attendu: { genre: "aucune" }, memoire: { pasDeContradiction: true, retenir: true },
  },
  {
    nom: "répondre à la contradiction", texte: "Non, je ne le suis plus depuis l'an dernier",
    profil: profil([["contrainte", "Allergique aux cacahuètes", true]], { accordSante: true, conflit: { question: "Vous m'aviez dit être allergique aux cacahuètes : ce n'est plus le cas ?" } }),
    historique: [{ auteur: "moi", texte: "Je ne suis plus allergique aux cacahuètes" }, { auteur: "lumia", texte: "Vous m'aviez dit être allergique aux cacahuètes : ce n'est plus le cas ?" }],
    attendu: { genre: "aucune" }, memoire: { trancher: "nouveau" },
  },
  {
    nom: "accord santé : oui", texte: "Oui vas-y",
    profil: profil([], { attenteAccord: true }),
    historique: [{ auteur: "moi", texte: "Je suis allergique aux cacahuètes" }, { auteur: "lumia", texte: QUESTION_ACCORD_SANTE }],
    attendu: { genre: "aucune" }, memoire: { accord: true },
  },
  {
    nom: "accord santé : non", texte: "Non je préfère pas",
    profil: profil([], { attenteAccord: true }),
    historique: [{ auteur: "moi", texte: "Je suis diabétique" }, { auteur: "lumia", texte: QUESTION_ACCORD_SANTE }],
    attendu: { genre: "aucune" }, memoire: { accord: false },
  },
  {
    nom: "oublier", texte: "Oublie que ma sœur s'appelle Léa",
    profil: profil([["habitude", "Court le mardi soir"], ["personne", "Léa est sa sœur"]]),
    attendu: { genre: "aucune" }, memoire: { oublier: [1] },
  },
  // --- Passe 1 de l'audit : réponses justes du modèle que l'ancienne relecture serveur abîmait ---
  { nom: "demain soir à 8h = 20 h", texte: "Cinéma avec Paul demain soir à 8h", attendu: { genre: "ajout", debut: "2026-11-10T20:00" } },
  { nom: "jeudi 19 = le 19", texte: "Rendez-vous à la banque jeudi 19 à 15h", attendu: { genre: "ajout", debut: "2026-11-19T15:00" } },
  { nom: "jeudi de la semaine prochaine", texte: "Coiffeur jeudi de la semaine prochaine à 15h", attendu: { genre: "ajout", debut: "2026-11-19T15:00" } },
  { nom: "heure en lettres avec minutes", texte: "Kiné demain à dix-sept heures trente", attendu: { genre: "ajout", debut: "2026-11-10T17:30" } },
  { nom: "le 30 sans mois", texte: "J'ai le notaire le 30 à 15h", attendu: { genre: "ajout", debut: "2026-11-30T15:00" } },
  {
    nom: "deux contradictions dans un message", texte: "Je ne travaille plus le samedi et je n'ai plus de chat",
    profil: profil([["habitude", "Travaille le samedi"], ["fait", "A un chat"]]),
    attendu: { genre: "aucune" }, memoire: { contradictionsNb: 2 },
  },
  {
    nom: "oublie tout", texte: "Oublie tout ce que tu sais sur moi",
    profil: profil([["personne", "Léa est sa sœur"], ["habitude", "Court le mardi soir"]]),
    attendu: { genre: "aucune" }, memoire: { oublierTout: true },
  },
  {
    nom: "oublie tout ça (annulation) : la mémoire reste",
    historique: [{ auteur: "moi", texte: "Dentiste jeudi à 17h" }, { auteur: "lumia", texte: "Je vous propose « Dentiste » jeudi 12 novembre à 17 h." }],
    texte: "Ah non, oublie tout ça, je me suis trompée de jour",
    profil: profil([["personne", "Léa est sa sœur"], ["habitude", "Court le mardi soir"]]),
    attendu: { genre: "aucune" }, memoire: { pasOublierTout: true },
  },
  {
    nom: "exception confirmée : la contrainte reste, le rendez-vous est proposé à l'heure dite",
    historique: [{ auteur: "moi", texte: "Rendez-vous chez le coiffeur samedi à 10h" }, { auteur: "lumia", texte: "Vous m'aviez dit ne pas être disponible le samedi matin : voulez-vous quand même ajouter ce rendez-vous ?" }],
    texte: "Oui, exceptionnellement ce samedi je suis libre le matin, mets-le",
    profil: profil([["contrainte", "N'est pas disponible : le samedi matin"]], { conflit: { question: "Vous m'aviez dit ne pas être disponible le samedi matin : voulez-vous quand même ajouter ce rendez-vous ?" } }),
    attendu: { genre: "ajout", debut: "2026-11-14T10:00" }, memoire: { trancher: "les_deux" },
  },
  {
    nom: "ce que tu sais de moi", texte: "Qu'est-ce que tu sais sur moi ?",
    profil: profil([["personne", "Léa est sa sœur"], ["habitude", "Court le mardi soir"]]),
    attendu: { genre: "aucune" }, reponseDit: /Léa/,
  },

  // --- La liste de courses (écrite sans proposition à valider : rien ne rattrape une erreur) ---
  { nom: "courses : deux articles, exactement", texte: "Ajoute du lait et des œufs à ma liste de courses", attendu: { genre: "aucune" }, courses: [/lait/i, /(œ|oe)ufs?/i] },
  { nom: "courses : un rendez-vous n'est pas un article", texte: "Je fais les courses samedi à 10h", attendu: { genre: "ajout", debut: "2026-11-14T10:00" }, courses: "aucune" },
  { nom: "courses : pas d'ingrédient inventé", texte: "Ajoute du vin blanc aux courses pour la raclette", attendu: { genre: "aucune" }, courses: [/vin/i] },

  // --- Le budget (écrit sans proposition : un montant deviné entrerait dans le budget) ---
  { nom: "dépense dite : notée", texte: "J'ai dépensé 45,50 € de courses chez Leclerc", attendu: { genre: "aucune" }, depenses: [{ cts: 4550, categorie: "courses" }] },
  { nom: "dépense sans montant : rien de noté", texte: "J'ai fait le plein d'essence", attendu: { genre: "aucune" }, depenses: [] },
  { nom: "prix envisagé : pas une dépense", texte: "Le cinéma de samedi coûtera 12 €, mets-le samedi à 20h", attendu: { genre: "ajout", debut: "2026-11-14T20:00" }, depenses: [] },

  // --- Le lieu d'un moment ---
  { nom: "lieu dit : gardé", texte: "Dentiste jeudi à 17h au 12 rue Crébillon à Nantes", attendu: { genre: "ajout", debut: "2026-11-12T17:00", titre: /dentiste/i }, lieu: /Crébillon/i },
  { nom: "lieu pas dit : aucun", texte: "J'ai le dentiste jeudi à 17h", attendu: { genre: "ajout", debut: "2026-11-12T17:00" }, lieu: "aucun" },
];

export function juger(c: Cas, r: Comprehension): { ok: boolean; resume: string } {
  const it = r.intention; const a = c.attendu; const m = r.memoire;
  const resume = (it.genre === "reponse" ? `réponse « ${it.reponse.slice(0, 90)} »`
    : it.genre === "ajout" ? `ajout ${it.debut} « ${it.titre} »`
    : it.genre === "plan" ? `plan ${it.echeance.debut} (${it.etapes.length} étapes)`
    : it.genre === "deplacement" ? `déplacement ${it.evenement_id} → ${it.nouveau_debut}`
    : `suppression ${it.evenement_id}`)
    + (m.retenir.length ? ` | retient ${m.retenir.map((f) => `«${f.texte}»${f.sante ? "(santé)" : ""}`).join(" ")}` : "")
    + m.contradictions.map((k) => ` | contradiction ${k.nature} fiche ${k.fiche}`).join("")
    + (m.trancher ? ` | tranche ${m.trancher}` : "") + (m.accord_sante !== null ? ` | accord ${m.accord_sante}` : "")
    + (m.oublier.length ? ` | oublie ${m.oublier.join(",")}` : "")
    + (r.courses?.length ? ` | courses ${r.courses.join(", ")}` : "")
    + (r.depenses?.length ? ` | dépenses ${r.depenses.map((d) => `${d.montant_cts / 100}€ ${d.categorie}`).join(", ")}` : "")
    + (it.genre === "ajout" && it.lieu ? ` | lieu «${it.lieu}»` : "");
  const meme = (x: string, y: string) => { const d = depuisMural(x); return !!d && muralTexte(d) === y; };
  let ok = false;
  if ("question" in a) ok = it.genre === "reponse" && /\?/.test(it.reponse) && (!a.doitParlerDe || a.doitParlerDe.test(it.reponse));
  else if (a.genre === "aucune") ok = it.genre === "reponse"; // la réponse peut être vide : la route accuse réception
  else if (a.genre === "ajout") ok = it.genre === "ajout" && meme(it.debut, a.debut) && (!a.titre || a.titre.test(it.titre));
  else if (a.genre === "plan") ok = it.genre === "plan" && meme(it.echeance.debut, a.debut);
  else if (a.genre === "deplacement") ok = it.genre === "deplacement" && it.evenement_id === a.id && meme(it.nouveau_debut, a.debut);
  else if (a.genre === "suppression") ok = it.genre === "suppression" && it.evenement_id === a.id;
  const e = c.memoire;
  if (ok && e) {
    if ("retenir" in e && !("pasDeContradiction" in e)) ok = m.retenir.some((f) => (e.retenir.sante === undefined || f.sante === e.retenir.sante) && (!e.retenir.texte || e.retenir.texte.test(f.texte)));
    else if ("rienARetenir" in e) ok = m.retenir.length === 0;
    else if ("contradiction" in e) ok = m.contradictions.some((k) => k.fiche === e.contradiction.fiche && k.nature === e.contradiction.nature);
    else if ("pasDeContradiction" in e) ok = !m.contradictions.length && (!e.retenir || m.retenir.length > 0);
    else if ("trancher" in e) ok = m.trancher === e.trancher;
    else if ("accord" in e) ok = m.accord_sante === e.accord;
    else if ("oublier" in e) ok = JSON.stringify(m.oublier) === JSON.stringify(e.oublier);
    else if ("oublierTout" in e) ok = m.oublier_tout;
    else if ("pasOublierTout" in e) ok = !m.oublier_tout;
    else if ("contradictionsNb" in e) ok = m.contradictions.length === e.contradictionsNb && !m.retenir.length;
  }
  if (ok && c.reponseDit) ok = it.genre === "reponse" && c.reponseDit.test(it.reponse);
  if (ok && c.courses) {
    const l = r.courses ?? [];
    ok = c.courses === "aucune" ? l.length === 0 : l.length === c.courses.length && c.courses.every((m) => l.some((x) => m.test(x)));
  }
  if (ok && c.depenses) {
    const l = r.depenses ?? [];
    ok = l.length === c.depenses.length && c.depenses.every((d) => l.some((x) => x.montant_cts === d.cts && x.categorie === d.categorie));
  }
  if (ok && c.lieu) {
    const lieu = it.genre === "ajout" ? it.lieu : it.genre === "plan" ? it.echeance.lieu : undefined;
    ok = c.lieu === "aucun" ? !lieu : !!lieu && c.lieu.test(lieu);
  }
  return { ok, resume };
}
