/**
 * Compréhension d'un message par Gemini, en UN SEUL appel (l'offre gratuite compte 500 appels par jour
 * pour tout le projet) : l'action sur l'agenda, ce qu'il faut retenir de la personne, et les
 * contradictions. Le modèle propose ; le serveur vérifie :
 *  - un jour ou une heure n'est retenu que si la personne l'a dit (citation relue, cf. lib/quand.ts) ;
 *  - les évènements et les fiches sont désignés par des numéros, jamais par des identifiants que le
 *    modèle pourrait inventer (astuce reprise de mem0).
 */
import { GoogleGenAI, type FunctionCall, type FunctionDeclaration } from "@google/genai";
import { ajouterJours, dateLongue, heureFr, jourCle, jourLong, muralTexte } from "@/lib/temps";
import { etablir, normaliser, questionManque, type Quand } from "@/lib/quand";
import { decouper } from "@/lib/courses";
import { CATEGORIES, centimes, estCategorie, montantDit, type Categorie } from "@/lib/budget";

export type Intention =
  | { genre: "plan"; echeance: { titre: string; debut: string; duree_min: number; lieu?: string }; etapes: { titre: string; duree_min: number; delai_apres_min?: number }[]; reponse: string }
  | { genre: "ajout"; titre: string; debut: string; duree_min: number; lieu?: string; reponse: string }
  | { genre: "deplacement"; evenement_id: string; nouveau_debut: string; reponse: string }
  | { genre: "suppression"; evenement_id: string; reponse: string }
  | { genre: "reponse"; reponse: string };

export const GENRES_FICHE = ["fait", "preference", "habitude", "personne", "contrainte"] as const;
export type GenreFiche = (typeof GENRES_FICHE)[number];
/** Les thèmes de la mémoire rangée (étape A). Une fiche de santé est toujours du thème « sante ». */
export const THEMES = ["famille", "travail", "sport", "habitudes", "projets", "sante", "autre"] as const;
export type Theme = (typeof THEMES)[number];
export const NOMS_THEMES: Record<Theme, string> = { famille: "Famille et proches", travail: "Travail et études", sport: "Sport", habitudes: "Habitudes et rythme", projets: "Projets", sante: "Santé", autre: "Autre" };
/** Le thème lu chez le modèle : inconnu = « autre » ; la santé l'emporte toujours. */
export const themeDe = (v: unknown, sante: boolean): Theme => sante ? "sante" : THEMES.includes(v as Theme) && v !== "sante" ? (v as Theme) : "autre";
export interface FaitAppris { genre: GenreFiche; theme?: Theme; texte: string; citation: string; sante: boolean }
export interface Contradiction { fiche: number; nature: "fait" | "demande"; nouveau_texte: string; citation: string; question: string; sante?: boolean }
export interface Memoire {
  retenir: FaitAppris[];
  contradictions: Contradiction[];
  trancher: "nouveau" | "ancien" | "les_deux" | null;
  accord_sante: boolean | null;
  oublier: number[];
  oublier_tout: boolean;
}
/** courses : les articles à ajouter à la liste de courses (ajoutés directement, sans proposition). */
export interface DepenseLue { montant_cts: number; categorie: Categorie; libelle: string | null; jour: string }
/** depenses : à noter directement. depenseSansMontant : une dépense dite sans montant lisible (on demande). */
export interface Comprehension { intention: Intention; memoire: Memoire; courses?: string[]; depenses?: DepenseLue[]; depenseSansMontant?: boolean }

/** Ce que Lumia sait de la personne, tel qu'on le montre au modèle (numéroté de 0 à n). */
export interface ProfilIA {
  fiches: { texte: string; genre: string; theme?: Theme; sante: boolean }[];
  conflit: { question: string } | null;
  accordSante: boolean | null;
  attenteAccord: boolean;
}
export const PROFIL_VIDE: ProfilIA = { fiches: [], conflit: null, accordSante: null, attenteAccord: false };

type Evt = { id: string; titre: string; debut: Date; fin: Date };
type Hist = { auteur: "moi" | "lumia"; texte: string; cree?: Date | string }[];

/** Un entier envoyé par le modèle ; null, "" ou false ne valent PAS 0. */
const entier = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isInteger(v) ? v : null;
  if (typeof v === "string" && /^\s*-?\d+\s*$/.test(v)) return Number(v);
  return null;
};

/** Le modèle peut renvoyer n'importe quel nombre : on le ramène dans des bornes raisonnables. */
const borne = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));
const texte = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);

const REPONSE = { type: "string", description: "Une ou deux phrases à dire à la personne, en français, au vouvoiement, sans emoji." };
const QUAND = {
  jour: { type: "string", description: "Le jour, AAAA-MM-JJ. Vide si la personne ne l'a pas dit." },
  jour_cite: { type: "string", description: "Les mots EXACTS de la personne qui donnent le jour, copiés de ses messages (ex. « jeudi », « le 21/11 », « demain »). Vide si elle ne l'a pas dit." },
  heure: { type: "string", description: "L'heure, HH:MM. Vide si la personne ne l'a pas dite." },
  heure_cite: { type: "string", description: "Les mots EXACTS de la personne qui donnent l'heure (ex. « 17h », « midi »). Vide si elle ne l'a pas dite." },
};
const LIEU = { lieu: { type: "string", description: "L'adresse ou le lieu, UNIQUEMENT si la personne l'a dit (ex. « 12 rue Crébillon à Nantes », « au stade de la Beaujoire »). Vide sinon : n'invente jamais un lieu." } };
const NUMERO = (quoi: string) => ({ type: "integer", description: `Le numéro de ${quoi} dans la liste fournie.` });

const fonctions: FunctionDeclaration[] = [
  {
    name: "proposer_plan",
    description: "Une échéance qui demande une préparation (un dîner, un départ, une rentrée). Décompose en étapes cachées, dans l'ordre, avec des durées réalistes. Aucun horaire pour les étapes : Lumia les place lui-même.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        echeance_titre: { type: "string", description: "Nom court, ex. « Le dîner, 6 personnes »." },
        ...QUAND,
        echeance_duree_min: { type: "integer", description: "Durée de l'échéance en minutes (120 pour un dîner)." },
        ...LIEU,
        etapes: {
          type: "array", minItems: 1, maxItems: 10,
          items: {
            type: "object",
            properties: {
              titre: { type: "string", description: "Action courte à l'infinitif, ex. « Commander les courses »." },
              duree_min: { type: "integer" },
              delai_apres_min: { type: "integer", description: "Attente après l'étape avant la suivante (un dessert qui refroidit). 0 sinon." },
            },
            required: ["titre", "duree_min"],
          },
        },
        reponse: REPONSE,
      },
      required: ["echeance_titre", "etapes", "reponse"],
    },
  },
  {
    name: "proposer_ajout",
    description: "Un évènement simple à ajouter (un rendez-vous, un cours). Remplis jour et heure UNIQUEMENT avec ce que la personne a dit.",
    parametersJsonSchema: {
      type: "object",
      properties: { titre: { type: "string" }, ...QUAND, duree_min: { type: "integer", description: "60 par défaut." }, ...LIEU, reponse: REPONSE },
      required: ["titre", "reponse"],
    },
  },
  {
    name: "proposer_deplacement",
    description: "Déplacer un évènement de l'agenda. Donne seulement ce qui change : un nouveau jour, une nouvelle heure, ou les deux.",
    parametersJsonSchema: {
      type: "object",
      properties: { evenement: NUMERO("l'évènement"), ...QUAND, reponse: REPONSE },
      required: ["evenement", "reponse"],
    },
  },
  {
    name: "proposer_suppression",
    description: "Retirer un évènement de l'agenda.",
    parametersJsonSchema: { type: "object", properties: { evenement: NUMERO("l'évènement"), reponse: REPONSE }, required: ["evenement", "reponse"] },
  },
  {
    name: "demander_precision",
    description: "Il manque une information pour agir (quel évènement, quoi exactement). Pose UNE question courte.",
    parametersJsonSchema: { type: "object", properties: { question: { type: "string" } }, required: ["question"] },
  },
  {
    name: "ajouter_courses",
    description: "La personne veut ajouter des articles à sa liste de courses (« ajoute du lait », « il faut racheter des œufs et du pain », « note le dentifrice pour les courses »). Ce n'est PAS l'agenda : rien à proposer, c'est ajouté directement. Peut s'appeler EN PLUS d'une action sur l'agenda.",
    parametersJsonSchema: {
      type: "object",
      properties: { articles: { type: "array", minItems: 1, maxItems: 20, items: { type: "string", description: "Un article, court, avec sa quantité si elle est dite, ex. « Lait », « 6 œufs », « Sel et poivre »." } } },
      required: ["articles"],
    },
  },
  {
    name: "noter_depense",
    description: "La personne dit avoir DÉPENSÉ de l'argent (« j'ai dépensé 45 € de courses », « 12 euros de cinéma hier », « payé 60 € d'essence »). C'est son budget, pas l'agenda : c'est noté directement. Jamais pour un prix futur ou envisagé.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        depenses: {
          type: "array", minItems: 1, maxItems: 10,
          items: {
            type: "object",
            properties: {
              montant: { type: "number", description: "Le montant en euros, EXACTEMENT celui dit (45.5 pour « 45,50 € »)." },
              categorie: { type: "string", enum: [...CATEGORIES], description: "courses (alimentation, supermarché), maison, transport (essence, train, parking), sorties (restaurant, bar, cinéma), sante, loisirs (sport, abonnements, jeux), vetements, autre." },
              libelle: { type: "string", description: "Quelques mots, ex. « Leclerc », « Cinéma ». Vide si rien de plus que la catégorie." },
              jour: QUAND.jour, jour_cite: QUAND.jour_cite,
            },
            required: ["montant", "categorie"],
          },
        },
      },
      required: ["depenses"],
    },
  },
  {
    name: "retenir",
    description: "La personne dit quelque chose de DURABLE sur elle (habitude, préférence, proche, travail, contrainte, santé). À appeler EN PLUS de l'action éventuelle. Jamais pour un rendez-vous ponctuel, jamais pour ce que Lumia a proposé, jamais pour une fiche déjà connue.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        faits: {
          type: "array", minItems: 1, maxItems: 5,
          items: {
            type: "object",
            properties: {
              genre: { type: "string", enum: [...GENRES_FICHE] },
              theme: { type: "string", enum: [...THEMES], description: "Le sujet : famille (proches, enfants, amis), travail (ou études), sport, habitudes (rythme, sommeil, repas, transports), projets (en cours ou à venir), sante (toute information de santé), autre." },
              texte: { type: "string", description: "Phrase courte et autonome, à la 3e personne, ex. « Travaille de 9 h à 18 h en semaine », « Léa est sa sœur »." },
              citation: { type: "string", description: "Les mots exacts de la personne." },
              sante: { type: "boolean", description: "Vrai pour une information de santé (allergie, maladie, traitement, régime médical, handicap)." },
              contredit: { type: "integer", description: "Le numéro de la fiche que ce fait rend FAUSSE (« ne travaille plus le samedi » contredit « travaille le samedi »), ou -1 si aucune. Un détail en plus ou une habitude de plus ne contredit rien." },
            },
            required: ["genre", "theme", "texte", "citation", "sante", "contredit"],
          },
        },
      },
      required: ["faits"],
    },
  },
  {
    name: "signaler_contradiction",
    description: "Ce que dit la personne ne peut PAS être vrai en même temps qu'une fiche connue. nature=fait : un fait nouveau contredit la fiche. nature=demande : la demande heurte la fiche (un gâteau aux cacahuètes pour quelqu'un d'allergique). N'appelle alors AUCUNE action : la question passe d'abord.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        fiche: NUMERO("la fiche contredite"),
        nature: { type: "string", enum: ["fait", "demande"] },
        nouveau_texte: { type: "string", description: "Le fait nouveau en phrase autonome (nature=fait), ou la demande (nature=demande)." },
        citation: { type: "string" },
        question: { type: "string", description: "La question à poser, qui rappelle ce qui était su, ex. « Vous m'aviez dit être allergique aux cacahuètes : ce n'est plus le cas ? »" },
        sante: { type: "boolean", description: "Vrai si le fait nouveau est une information de santé (allergie, maladie, traitement, régime médical, handicap)." },
      },
      required: ["fiche", "nature", "nouveau_texte", "citation", "question", "sante"],
    },
  },
  {
    name: "trancher",
    description: "La personne répond à la contradiction en attente. nouveau = le nouveau fait remplace l'ancien, ou la fiche ne vaut plus DU TOUT. ancien = l'ancien reste vrai (et elle renonce à sa demande). les_deux = les deux sont vrais, ou la fiche reste vraie mais la personne maintient sa demande cette fois (« exceptionnellement »). Si elle maintient sa demande, propose aussi l'action.",
    parametersJsonSchema: { type: "object", properties: { choix: { type: "string", enum: ["nouveau", "ancien", "les_deux"] } }, required: ["choix"] },
  },
  {
    name: "accord_sante",
    description: "La personne répond à la question d'accord pour retenir des informations de santé, ou retire un accord donné (accord=false).",
    parametersJsonSchema: { type: "object", properties: { accord: { type: "boolean" } }, required: ["accord"] },
  },
  {
    name: "oublier",
    description: "La personne demande d'oublier une ou plusieurs fiches, ou tout ce que tu sais d'elle (tout=true).",
    parametersJsonSchema: { type: "object", properties: { fiches: { type: "array", items: NUMERO("la fiche") }, tout: { type: "boolean", description: "Vrai seulement si la personne demande d'oublier TOUT." } } },
  },
];

function calendrier(maintenant: Date): string {
  const cle = jourCle(maintenant);
  return Array.from({ length: 15 }, (_, i) => { const j = ajouterJours(cle, i); return `${jourLong(j)} ${dateLongue(j)} = ${j}`; }).join(" ; ");
}

/** Un texte saisi par la personne tient sur une ligne du prompt : un retour à la ligne y imiterait une consigne. */
const uneLigne = (t: string) => t.replace(/\s+/g, " ").trim();

/**
 * Les fiches rangées par thème, sous un sommaire (comme un index qui renvoie aux bons mémos). TOUTES
 * sont montrées, et chacune garde son numéro : une fiche invisible ne pourrait être ni oubliée ni
 * contredite en parlant, et les fonctions désignent les fiches par ces numéros.
 */
export function fichesRangees(fiches: ProfilIA["fiches"]): string {
  if (!fiches.length) return "(rien encore)";
  const parTheme = new Map<Theme, string[]>();
  fiches.forEach((f, i) => {
    const t = themeDe(f.theme, f.sante);
    parTheme.set(t, [...(parTheme.get(t) ?? []), `${i}. [${f.genre}${f.sante ? ", santé" : ""}] ${uneLigne(f.texte)}`]);
  });
  const presents = THEMES.filter((t) => parTheme.has(t));
  const sommaire = presents.map((t) => `${NOMS_THEMES[t]} (${parTheme.get(t)!.length})`).join(", ");
  return `Sommaire : ${sommaire}.\n` + presents.map((t) => `## ${NOMS_THEMES[t]} :\n${parTheme.get(t)!.join("\n")}`).join("\n");
}

function blocProfil(p: ProfilIA): string {
  const fiches = fichesRangees(p.fiches);
  const accord = p.accordSante === true ? "donné" : p.accordSante === false ? "REFUSÉ : ne retiens aucune information de santé" : "jamais demandé";
  return `Ce que tu sais de la personne (fiches numérotées, rangées par thème) :
${fiches}
Accord pour les informations de santé : ${accord}.${p.attenteAccord ? " Une question d'accord santé attend sa réponse : si la personne dit oui ou non, appelle accord_sante." : ""}${p.conflit ? `\nContradiction en attente de réponse : « ${uneLigne(p.conflit.question)} ». Si la personne y répond, appelle trancher.` : ""}`;
}

export function consignes(maintenant: Date, agenda: Evt[], profil: ProfilIA): string {
  const liste = agenda.length
    ? agenda.map((e, i) => `${i}. ${jourLong(jourCle(e.debut))} ${muralTexte(e.debut).slice(0, 10)} de ${heureFr(e.debut)} à ${heureFr(e.fin)} : ${uneLigne(e.titre)}`).join("\n")
    : "(aucun évènement)";
  return `Tu es Lumia, un assistant d'organisation du quotidien, en français. Tu es une IA et tu ne le caches jamais.
Nous sommes le ${jourLong(jourCle(maintenant))} ${muralTexte(maintenant).replace("T", " à ")} (heure de Paris).
Calendrier : ${calendrier(maintenant)}.
Tu proposes, la personne valide : tu n'écris jamais rien toi-même dans l'agenda.

Règles pour l'agenda :
- AVANT toute proposition, relis les fiches de genre contrainte : si le moment demandé tombe pendant une indisponibilité connue, ou si la demande heurte une contrainte (allergie, régime), appelle signaler_contradiction avec nature=demande et ne propose rien.
- N'INVENTE JAMAIS un jour ou une heure. Ne remplis jour et heure qu'avec ce que la personne a dit dans ses messages, et recopie ses mots exacts dans jour_cite et heure_cite. S'il manque le jour ou l'heure, appelle quand même proposer_ajout ou proposer_plan avec les champs vides : Lumia posera la question.
- « la semaine prochaine », « dans trois semaines » ne sont pas un jour : laisse le jour vide.
- Si la personne complète ou confirme une demande des messages précédents (« mardi 14h30 » après « Quel jour ? », « oui, mets-le »), reprends la demande d'origine avec toutes les informations dites, et recopie jour_cite et heure_cite depuis le message où elles ont été dites.
- Une échéance qui demande une préparation : proposer_plan. Un rendez-vous simple : proposer_ajout.
- Déplacer ou retirer : le numéro de l'agenda. Si l'évènement n'est pas dans l'agenda ou si c'est ambigu, demander_precision.
- Ne donne aucun conseil médical, juridique ou financier.

Budget : quand la personne dit avoir dépensé de l'argent, appelle noter_depense avec le montant EXACT qu'elle a dit. Ne devine jamais un montant.

Liste de courses : quand la personne veut ajouter quelque chose à acheter, appelle ajouter_courses avec les articles qu'elle a nommés, et rien qu'eux (n'ajoute pas d'ingrédients qu'elle n'a pas dits).

Règles pour la mémoire :
- Quand la personne dit quelque chose de durable sur elle, appelle retenir EN PLUS du reste. Un rendez-vous ponctuel n'est pas une fiche.
- Une information de santé (allergie, maladie, traitement, régime médical) porte sante=true.
- Dans retenir, le champ contredit donne le numéro de la fiche que le fait rend fausse (« ne … plus », « a arrêté », « n'est plus », « a changé de… »), sinon -1.
- Contradiction : seulement si les deux ne PEUVENT PAS être vrais en même temps. La récence seule n'est pas une contradiction ; deux évènements à des dates différentes non plus ; un détail en plus non plus. Exemples : « travaille le samedi » puis « ne travaille plus le samedi » = contradiction ; « court le mardi » puis « court le jeudi » = pas de contradiction.
- Si une demande heurte une fiche (une recette avec un aliment auquel la personne est allergique, un rendez-vous pendant une indisponibilité connue), appelle signaler_contradiction avec nature=demande et rien d'autre.
- Si la personne demande ce que tu sais d'elle, réponds à partir des fiches, sans appeler de fonction. Si elle demande d'oublier quelque chose, appelle oublier (tout=true si elle demande d'oublier tout). Si elle retire son accord pour la santé, appelle accord_sante avec accord=false.

${blocProfil(profil)}

Agenda des 14 prochains jours (numérotés) :
${liste}

Réponses courtes, au vouvoiement, sans emoji, sans tiret long.`;
}

export const MEMOIRE_VIDE: Memoire = { retenir: [], contradictions: [], trancher: null, accord_sante: null, oublier: [], oublier_tout: false };
const VIDE = MEMOIRE_VIDE;
const ACTIONS = new Set(["proposer_plan", "proposer_ajout", "proposer_deplacement", "proposer_suppression", "demander_precision", "signaler_contradiction"]);

/** La question posée quand un fait nouveau contredit une fiche : elle rappelle ce qui était su. */
const questionContradiction = (f: { texte: string }) => `Vous m'aviez dit : « ${f.texte} ». Ce n'est plus le cas ?`;

/** Lit les appels de fonction du modèle et sépare l'action de la mémoire. */
function lireMemoire(appels: FunctionCall[], fiches: ProfilIA["fiches"]): Memoire {
  const m: Memoire = { ...VIDE, retenir: [], contradictions: [], oublier: [] };
  const fiche = (v: unknown) => { const n = entier(v); return n !== null && n >= 0 && n < fiches.length ? n : null; };
  for (const a of appels) {
    const x = (a.args ?? {}) as Record<string, unknown>;
    if (a.name === "retenir" && Array.isArray(x.faits)) {
      for (const f of x.faits.slice(0, 5) as Record<string, unknown>[]) {
        const genre = GENRES_FICHE.includes(f.genre as GenreFiche) ? (f.genre as GenreFiche) : "fait";
        // Rangé en santé par le modèle sans être marqué santé : on le traite comme de la santé (accord demandé).
        const sante = f.sante === true || f.theme === "sante";
        const theme = themeDe(f.theme, sante);
        const t = texte(f.texte);
        if (!t) continue;
        const contre = fiche(f.contredit);
        // Un fait qui rend une fiche fausse devient une question, jamais un écrasement.
        if (contre !== null) m.contradictions.push({ fiche: contre, nature: "fait", nouveau_texte: t, citation: texte(f.citation, 300), question: questionContradiction(fiches[contre]), sante });
        else m.retenir.push({ genre, theme, texte: t, citation: texte(f.citation, 300), sante });
      }
    } else if (a.name === "signaler_contradiction") {
      const n = fiche(x.fiche);
      if (n !== null && texte(x.question)) m.contradictions.push({ fiche: n, nature: x.nature === "demande" ? "demande" : "fait", nouveau_texte: texte(x.nouveau_texte), citation: texte(x.citation, 300), question: texte(x.question, 300), sante: x.sante === true });
    } else if (a.name === "trancher" && ["nouveau", "ancien", "les_deux"].includes(String(x.choix))) {
      m.trancher = x.choix as Memoire["trancher"];
    } else if (a.name === "accord_sante" && typeof x.accord === "boolean") {
      m.accord_sante = x.accord;
    } else if (a.name === "oublier") {
      m.oublier_tout = x.tout === true;
      if (Array.isArray(x.fiches)) m.oublier = [...new Set(x.fiches.map(fiche).filter((n): n is number => n !== null))];
    }
  }
  // Un fait qui contredit attend la réponse de la personne : il ne doit pas entrer en plus par retenir.
  // Une seule contradiction par fiche ; on compare les textes (deux faits peuvent partager une citation).
  m.contradictions = m.contradictions.filter((c, i, t) => t.findIndex((d) => d.fiche === c.fiche) === i);
  const enAttente = new Set(m.contradictions.filter((c) => c.nature === "fait").map((c) => normaliser(c.nouveau_texte)));
  m.retenir = m.retenir.filter((f) => !enAttente.has(normaliser(f.texte)));
  return m;
}

/**
 * Le lieu donné par le modèle, gardé seulement si la personne l'a dit : au moins un mot de 4 lettres
 * ou plus du lieu (ou un numéro de rue) se retrouve dans ses messages. Sinon il est inventé, on l'écarte.
 */
export function lieuDit(v: unknown, dits: string[]): string | undefined {
  const lieu = typeof v === "string" ? texte(v, 200) : "";
  if (!lieu) return undefined;
  const dit = ` ${normaliser(dits.join(" "))} `;
  const mots = normaliser(lieu).split(" ").filter((m) => m.length >= 4 || /^\d+$/.test(m));
  return mots.some((m) => dit.includes(` ${m} `)) ? lieu : undefined;
}

/** « Jeudi 12 novembre à 17 h » : la date telle que Lumia la confirme. */
const quandFr = (debut: string) => { const [j, h] = debut.split("T"); return `${jourLong(j).toLowerCase()} ${dateLongue(j)} à ${h.replace(":", " h ").replace(/ h 00$/, " h")}`; };

/**
 * L'action, vérifiée : jour et heure établis par le serveur, numéros remplacés par les vrais
 * identifiants. Une information manquante devient une question.
 */
function lireAction(a: FunctionCall | undefined, dits: string[], maintenant: Date, agenda: Evt[]): Intention {
  if (!a) return { genre: "reponse", reponse: "" };
  const x = (a.args ?? {}) as Record<string, unknown>;
  const reponse = texte(x.reponse ?? x.question, 400);
  const quand = x as Quand;
  const evt = () => { const n = entier(x.evenement); return n !== null && n >= 0 ? agenda[n] : undefined; };
  switch (a.name) {
    case "demander_precision":
      return { genre: "reponse", reponse };
    case "signaler_contradiction":
      // La question est posée par la mémoire (fait) ou par comprendre (demande) : jamais deux fois.
      return { genre: "reponse", reponse: "" };
    case "proposer_ajout":
    case "proposer_plan": {
      const titre = texte(a.name === "proposer_plan" ? x.echeance_titre : x.titre, 120) || "Rendez-vous";
      const { jour, heure } = etablir(quand, dits, maintenant);
      if (!jour || !heure) return { genre: "reponse", reponse: questionManque(`« ${titre} »`, { jour: !jour, heure: !heure }) };
      const debut = `${jour}T${heure}`;
      if (debut <= muralTexte(maintenant)) return { genre: "reponse", reponse: `Ce moment est déjà passé. C'est pour quand, « ${titre} » ?` };
      // La phrase du modèle peut citer sa date à lui : si le serveur a corrigé, on dit la bonne.
      const dit = `${x.jour ?? ""}T${x.heure ?? ""}` === debut ? reponse : "";
      if (a.name === "proposer_ajout") {
        return { genre: "ajout", titre, debut, duree_min: borne(Number(x.duree_min) || 60, 5, 720), lieu: lieuDit(x.lieu, dits), reponse: dit || `Je vous propose « ${titre} » ${quandFr(debut)}.` };
      }
      const etapes = (Array.isArray(x.etapes) ? x.etapes : []).slice(0, 10).map((e: Record<string, unknown>) => ({
        titre: texte(e.titre, 120) || "Étape", duree_min: borne(Number(e.duree_min) || 30, 5, 480), delai_apres_min: borne(Number(e.delai_apres_min) || 0, 0, 1440),
      }));
      return { genre: "plan", echeance: { titre, debut, duree_min: borne(Number(x.echeance_duree_min) || 120, 15, 720), lieu: lieuDit(x.lieu, dits) }, etapes, reponse: dit || `Voici comment préparer « ${titre} », ${quandFr(debut)}.` };
    }
    case "proposer_deplacement": {
      const e = evt();
      if (!e) return { genre: "reponse", reponse: "Je n'ai pas retrouvé cet évènement dans votre agenda. Lequel voulez-vous déplacer ?" };
      const lu = etablir(quand, dits, maintenant);
      if (!lu.jour && !lu.heure) return { genre: "reponse", reponse: `À quel moment voulez-vous déplacer « ${e.titre} » ?` };
      // Ce qui n'a pas été dit reste comme avant : « décale à vendredi » garde l'heure.
      const [jourAvant, heureAvant] = muralTexte(e.debut).split("T");
      const debut = `${lu.jour ?? jourAvant}T${lu.heure ?? heureAvant}`;
      if (debut <= muralTexte(maintenant)) return { genre: "reponse", reponse: `Ce moment est déjà passé. Où voulez-vous mettre « ${e.titre} » ?` };
      return { genre: "deplacement", evenement_id: e.id, nouveau_debut: debut, reponse: `Je vous propose de déplacer « ${e.titre} » ${quandFr(debut)}.` };
    }
    case "proposer_suppression": {
      const e = evt();
      if (!e) return { genre: "reponse", reponse: "Je n'ai pas retrouvé cet évènement dans votre agenda. Lequel voulez-vous retirer ?" };
      // Toujours la phrase du serveur : celle du modèle peut nommer un autre évènement.
      return { genre: "suppression", evenement_id: e.id, reponse: `Je vous propose de retirer « ${e.titre} », ${quandFr(muralTexte(e.debut))}.` };
    }
    default:
      return { genre: "reponse", reponse };
  }
}

/** Le code HTTP d'une erreur du SDK (status, ou « "code": 429 » dans le message). */
export function codeErreur(e: unknown): number | null {
  const s = (e as { status?: number })?.status;
  if (typeof s === "number") return s;
  const m = /"code":\s*(\d{3})/.exec(String((e as Error)?.message ?? ""));
  return m ? Number(m[1]) : null;
}

export const DELAI_GEMINI_MS = 25_000;
const delaiGemini = () => Number(process.env.GEMINI_DELAI_MS) || DELAI_GEMINI_MS;

export async function comprendre(
  message: string,
  maintenant: Date,
  agenda: Evt[],
  historique: Hist,
  profil: ProfilIA = PROFIL_VIDE,
): Promise<Comprehension> {
  const cle = process.env.GEMINI_API_KEY;
  if (!cle) return { intention: { genre: "reponse", reponse: "Je ne suis pas encore branchée à mon modèle de langage : pour l'instant, je ne peux pas comprendre votre demande." }, memoire: MEMOIRE_VIDE };
  // Délai maximal : nginx coupe à 60 s ; au-delà, la personne verrait une erreur alors que sa demande
  // aboutirait quand même (et la redemanderait). 25 s, plus un seul nouvel essai court sur 503.
  const ia = new GoogleGenAI({ apiKey: cle, httpOptions: { timeout: delaiGemini() } });
  const demande = {
    model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
    contents: [
      ...historique.slice(-8).map((m) => ({ role: m.auteur === "moi" ? "user" : "model", parts: [{ text: m.texte }] })),
      { role: "user", parts: [{ text: message }] },
    ],
    config: { systemInstruction: consignes(maintenant, agenda, profil), tools: [{ functionDeclarations: fonctions }], temperature: 0.2 },
  };
  // « Modèle surchargé » (503) passe souvent au second essai ; un quota épuisé (429), non.
  const r = await ia.models.generateContent(demande).catch(async (e) => {
    if (codeErreur(e) !== 503) throw e;
    await new Promise((ok) => setTimeout(ok, 1500));
    return ia.models.generateContent(demande);
  });
  const appels = r.functionCalls ?? [];
  // Ce que la personne a dit dans la demande en cours (30 dernières minutes) : seules sources admises
  // pour un jour ou une heure. Une date d'une demande plus ancienne ne doit pas resservir.
  const recent = maintenant.getTime() - 30 * 60_000;
  const dits = [...historique.filter((m) => m.auteur === "moi" && (!m.cree || new Date(m.cree).getTime() >= recent)).slice(-4).map((m) => m.texte), message];
  const memoire = lireMemoire(appels, profil.fiches);
  const action = appels.find((a) => ACTIONS.has(a.name ?? ""));
  let intention = lireAction(action, dits, maintenant, agenda);
  const courses = decouper(appels.filter((a) => a.name === "ajouter_courses").flatMap((a) => { const l = (a.args as { articles?: unknown })?.articles; return Array.isArray(l) ? l : []; }).map((x) => texte(x, 80)));
  // Une demande qui heurte une fiche : on pose la question avant toute action.
  const heurte = memoire.contradictions.find((c) => c.nature === "demande");
  if (heurte) intention = { genre: "reponse", reponse: heurte.question };
  // « Oublie tout » efface toute la mémoire sans retour : comme une date, il doit avoir été DIT.
  // « Oublie tout ça, je me suis trompée de jour » annule une demande, pas la mémoire : on demande.
  if (memoire.oublier_tout && !oubliTotalDemande(message, historique)) {
    memoire.oublier_tout = false;
    intention = { genre: "reponse", reponse: QUESTION_OUBLI_TOTAL };
  }
  // Réponse vide : la route accuse réception d'après ce que la mémoire a VRAIMENT fait.
  // Les dépenses : un montant n'est gardé que s'il a été DIT ; le jour, s'il est dit, sinon aujourd'hui, jamais dans le futur.
  const aujourdhui = jourCle(maintenant);
  let depenseSansMontant = false;
  const depenses: DepenseLue[] = [];
  for (const a of appels.filter((x) => x.name === "noter_depense")) {
    const l = (a.args as { depenses?: unknown })?.depenses;
    for (const d of (Array.isArray(l) ? l : []).slice(0, 10) as Record<string, unknown>[]) {
      const cts = centimes(d.montant);
      if (!cts || !montantDit(cts, dits)) { depenseSansMontant = true; continue; }
      const lu = d.jour_cite ? etablir({ jour: d.jour as string, jour_cite: d.jour_cite as string }, dits, maintenant).jour : null;
      depenses.push({ montant_cts: cts, categorie: estCategorie(d.categorie) ? d.categorie : "autre", libelle: texte(d.libelle, 80) || null, jour: lu && lu <= aujourdhui ? lu : aujourdhui });
    }
  }
  // Seulement des courses ou des dépenses : la route dit elle-même ce qu'elle a VRAIMENT noté (le texte du modèle peut l'inventer).
  if ((courses.length || depenses.length || depenseSansMontant) && !action && !heurte) intention = { genre: "reponse", reponse: "" };
  else if (intention.genre === "reponse" && !intention.reponse) intention = { genre: "reponse", reponse: texte(r.text, 600) };
  return { intention, memoire, courses: heurte ? [] : courses, depenses: heurte ? [] : depenses, depenseSansMontant: !heurte && depenseSansMontant && !depenses.length };
}

export const QUESTION_OUBLI_TOTAL = "Voulez-vous que j'oublie tout ce que je sais de vous ?";
const MOTS_MEMOIRE = /\b(sais|savez|moi|memoire|souviens|souvenir|retenu|retiens|connais|profil|fiches|donnees)\b/;

/** Vrai si la personne a demandé d'oublier TOUT ce que Lumia sait d'elle, ou a répondu à la question
 *  posée juste avant (le modèle a alors compris son « oui »). */
export function oubliTotalDemande(message: string, historique: Hist): boolean {
  const dit = normaliser(message);
  if (/\btout\b/.test(dit) && MOTS_MEMOIRE.test(dit)) return true;
  const avant = [...historique].reverse().find((m) => m.auteur === "lumia");
  return avant?.texte.trim() === QUESTION_OUBLI_TOTAL;
}
