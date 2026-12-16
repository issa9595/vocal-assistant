/**
 * « Quand ? » : le serveur, pas le modèle, décide si un jour et une heure ont VRAIMENT été dits.
 *
 * Le modèle renvoie une valeur ET la citation exacte de la personne. Le serveur :
 *  1. vérifie que la citation figure d'un seul tenant dans UN message de la personne ;
 *  2. vérifie que la valeur du modèle colle à la citation (jour de la semaine, numéro du jour, mois,
 *     « demain », « semaine prochaine », heure en chiffres, « soir », « midi », minutes dites) ;
 *  3. sans valeur du modèle, lit la citation lui-même (premier jour qui respecte tous les repères,
 *     lecteur maison pour les heures).
 * Désaccord, ou citation sans repère reconnu : rien n'est établi, Lumia pose la question. Le serveur
 * ne remplace jamais une valeur du modèle par sa propre lecture : l'audit du 10/11/2026 a montré que
 * le modèle comprend mieux « jeudi 19 », « demain soir à 8h » ou « dix-sept heures trente ».
 * Toutes les dates sont des heures « murales » de Paris (cf. temps.ts).
 */
import { versMural } from "./temps";

/** Minuscules, sans accents, ponctuation réduite, tous alphabets gardés (Анна, 王芳). */
export function normaliser(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[’`]/g, "'").replace(/[^\p{L}\p{N}':/]+/gu, " ").trim();
}

const MOTS_VIDES = new Set(["a", "le", "la", "les", "de", "du", "des", "l", "d", "au", "pour", "vers", "un", "une", "et", "ce", "cette"]);
const mots = (s: string) => normaliser(s).replace(/'/g, " ").split(" ").filter((m) => m && !MOTS_VIDES.has(m));

/**
 * La citation a-t-elle été dite ? Ses mots (sans les petits mots) doivent se suivre dans UN même
 * message : « jeudi 17h » est retrouvé dans « jeudi à 17h », mais « le 3 décembre » n'est pas
 * reconstitué à partir de « j'ai 3 enfants » et « en décembre je pars ».
 */
export function citationDite(citation: string | undefined, dits: string[]): boolean {
  const c = mots(citation ?? "");
  if (!c.length) return false;
  return dits.some((d) => {
    const m = mots(d);
    for (let i = 0; i + c.length <= m.length; i++) if (c.every((x, k) => m[i + k] === x)) return true;
    return false;
  });
}

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
const NOM_MOIS = MOIS.join("|");
const deux = (n: number) => String(n).padStart(2, "0");
type Jour = { a: number; m: number; j: number };
export const cleJour = (w: Jour) => `${w.a}-${deux(w.m)}-${deux(w.j)}`;
const deCle = (c: string): Jour => { const [a, m, j] = c.split("-").map(Number); return { a, m, j }; };
function plusJours(w: Jour, n: number): Jour {
  const d = new Date(Date.UTC(w.a, w.m - 1, w.j + n));
  return { a: d.getUTCFullYear(), m: d.getUTCMonth() + 1, j: d.getUTCDate() };
}
const jourSemaine = (w: Jour) => new Date(Date.UTC(w.a, w.m - 1, w.j)).getUTCDay();
const ecartJours = (a: Jour, b: Jour) => Math.round((Date.UTC(b.a, b.m - 1, b.j) - Date.UTC(a.a, a.m - 1, a.j)) / 86_400_000);
/** Nombre de jours jusqu'au lundi de la semaine suivante. */
const versLundiSuivant = (ici: Jour) => 7 - ((jourSemaine(ici) + 6) % 7);

/** Au-delà de 300 jours, on redemande plutôt que de poser un rendez-vous dans presque un an. */
const HORIZON = 300;

const AUJOURDHUI = /\baujourd'? ?hui\b|\bce soir\b|\bce matin\b|\bcet apres ?midi\b/;

/** Ce que la citation impose au jour. Vide = aucun repère reconnu : on ne peut rien vérifier. */
function reperesJour(c: string, ici: Jour): ((j: Jour) => boolean)[] {
  const r: ((j: Jour) => boolean)[] = [];
  const nom = JOURS.findIndex((x) => new RegExp(`\\b${x}\\b`).test(c));
  if (nom >= 0) r.push((j) => jourSemaine(j) === nom);
  const mois = MOIS.findIndex((x) => new RegExp(`\\b${x}\\b`).test(c));
  if (mois >= 0) r.push((j) => j.m === mois + 1);
  const date = /\b(\d{1,2})\s*\/\s*(\d{1,2})\b/.exec(c);
  if (date) r.push((j) => j.j === +date[1] && j.m === +date[2]);
  // Un numéro de jour : « le 30 », « jeudi 19 », « 3 décembre », « 1er ». Pas « 17h » ni « 3 jours ».
  const num = date ? null : new RegExp(`(?:\\ble\\s+|\\b(?:${JOURS.join("|")})\\s+)(\\d{1,2})(?:er)?\\b(?!\\s*(?:h\\b|heures?|:|jours?))|\\b(\\d{1,2})(?:er)?\\s+(?:${NOM_MOIS})\\b`).exec(c);
  const n = num ? Number(num[1] ?? num[2]) : null;
  if (n !== null) r.push((j) => j.j === n);
  if (AUJOURDHUI.test(c)) r.push((j) => ecartJours(ici, j) === 0);
  else if (/\bapres ?demain\b/.test(c)) r.push((j) => ecartJours(ici, j) === 2);
  else if (/\bdemain\b/.test(c)) r.push((j) => ecartJours(ici, j) === 1);
  const dans = /\bdans (\d+) jours?\b/.exec(c);
  if (dans) r.push((j) => ecartJours(ici, j) === Number(dans[1]));
  // Un jour nommé sans numéro : la semaine prochaine si c'est dit, sinon dans les 7 jours qui viennent
  // (« jeudi » dit un jeudi = celui de la semaine suivante, pas aujourd'hui).
  if (nom >= 0 && n === null && !date && !dans) {
    if (/\bsemaine prochaine\b/.test(c)) { const l = versLundiSuivant(ici); r.push((j) => { const e = ecartJours(ici, j); return e >= l && e < l + 7; }); }
    // « vendredi prochain » se dit pour le vendredi qui vient comme pour celui d'après : les deux sont
    // admis, et la proposition affiche la date complète, que la personne valide.
    else if (/\bprochaine?\b/.test(c)) r.push((j) => { const e = ecartJours(ici, j); return e >= 1 && e <= 14; });
    else if (!/\bdernier\b/.test(c)) r.push((j) => { const e = ecartJours(ici, j); return e >= 1 && e <= 7; });
    else r.push(() => false); // « jeudi dernier » est passé
  }
  return r;
}

/** Un jour retenu : date réelle, à venir, à moins d'un an, et qui respecte tous les repères. */
function valideJour(valeur: string | undefined, ici: Jour, reperes: ((j: Jour) => boolean)[]): string | null {
  // Le modèle écrit parfois « 2026-11-12T17:00 » au lieu de « 2026-11-12 » : seule la date compte ici.
  const cle = /^\d{4}-\d{2}-\d{2}/.exec(valeur ?? "")?.[0];
  if (!cle) return null;
  const j = deCle(cle);
  if (cleJour(plusJours(j, 0)) !== cle) return null; // 31 février, 13e mois
  const e = ecartJours(ici, j);
  if (e < 0 || e > HORIZON) return null;
  return reperes.length && reperes.every((ok) => ok(j)) ? cle : null;
}

/** Lecture du jour par le serveur seul (quand le modèle n'a pas donné de valeur). */
export function lireJour(citation: string, maintenant: Date): string | null {
  const c = normaliser(citation);
  if (!c) return null;
  const w = versMural(maintenant); const ici = { a: w.a, m: w.m, j: w.j };
  const reperes = reperesJour(c, ici);
  if (!reperes.length) return null;
  // Les 300 prochains jours, le premier qui respecte tous les repères. Au-delà, une date sans année
  // (« le 2/11 » dit le 9/11) est presque toujours une erreur : on redemande.
  for (let i = 0; i <= HORIZON; i++) { const j = plusJours(ici, i); if (reperes.every((ok) => ok(j))) return cleJour(j); }
  return null;
}

const NOMBRES: Record<string, number> = { une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, "dix sept": 17, "dix huit": 18, "dix neuf": 19, vingt: 20, "vingt et une": 21, "vingt deux": 22, "vingt trois": 23 };
const MINUTES: [string, number][] = Object.entries({ "cinquante cinq": 55, "quarante cinq": 45, "trente cinq": 35, "vingt cinq": 25, cinquante: 50, quarante: 40, trente: 30, demie: 30, demi: 30, vingt: 20, quinze: 15, quart: 15, dix: 10, cinq: 5 });
const SOIR = /\b(du soir|de l'apres ?midi|apres ?midi|soir)\b/;

const heuresEnChiffres = (c: string) => {
  let s = c;
  for (const [mot, n] of Object.entries(NOMBRES).sort((x, y) => y[0].length - x[0].length)) s = s.replace(new RegExp(`\\b${mot} heures?\\b`, "g"), `${n} h`);
  return s;
};

/** Ce que la citation dit de l'heure : les heures possibles, et les minutes si elles sont dites. */
function reperesHeure(citation: string): { heures: number[]; minutes: number | null } | null {
  const c = heuresEnChiffres(normaliser(citation));
  if (/\bdans\s+\d+\s*(h|heures?)\b/.test(c)) return null; // « dans 2 heures » est une durée, pas une heure
  let h: number | null = null; let mn: number | null = null;
  const m = /\b(\d{1,2})\s*(?:h|heures?|:)\s*(\d{2})?(?!\d)/.exec(c);
  if (/(?<!apres )\bmidi\b/.test(c)) h = 12;
  else if (/\bminuit\b/.test(c)) h = 0;
  else if (m) { h = Number(m[1]); if (m[2]) mn = Number(m[2]); }
  if (h === null || h > 23 || (mn !== null && mn > 59)) return null;
  if (/\bmoins le quart\b/.test(c)) { h = (h + 23) % 24; mn = 45; }
  else if (mn === null) {
    const apres = /(?:heures?|h|midi|minuit)\b\s+(?:et\s+)?([a-z]+(?:\s+[a-z]+)?)/.exec(c);
    const trouve = apres && MINUTES.find(([mot]) => apres[1] === mot || apres[1].startsWith(`${mot} `));
    if (trouve) mn = trouve[1];
  }
  const heures = h === 0 || h >= 12 ? [h] : SOIR.test(c) ? [h + 12] : /\bmatin\b/.test(c) ? [h] : [h, h + 12];
  return { heures, minutes: mn };
}

/** Lecture de l'heure par le serveur seul : « 17h », « 17 h 30 », « midi », « 8h du soir ». */
export function lireHeure(citation: string): string | null {
  const r = reperesHeure(citation);
  return r ? `${deux(r.heures[0])}:${deux(r.minutes ?? 0)}` : null;
}

/**
 * L'heure du modèle colle-t-elle à la citation (heure possible, minutes si elles sont dites) ?
 * Le modèle écrit parfois « 17h », « 17:00:00 » ou « 2026-11-12T17:00 » : on lit l'heure dans tous ces
 * formats ; s'il n'y en a pas de lisible, c'est la citation, déjà vérifiée, qui fait foi.
 */
function valideHeure(heure: string, citation: string): string | null {
  const r = reperesHeure(citation);
  if (!r) return null;
  const m = /(?:^|T|\s)(\d{1,2})\s*(?:h|:)\s*(\d{2})?/.exec(heure);
  if (!m) return lireHeure(citation);
  const h = Number(m[1]), mn = m[2] ? Number(m[2]) : 0;
  if (h > 23 || mn > 59 || !r.heures.includes(h)) return null;
  if (r.minutes !== null && r.minutes !== mn) return null;
  return `${deux(h)}:${deux(mn)}`;
}

export interface Quand { jour?: string; jour_cite?: string; heure?: string; heure_cite?: string }
export interface QuandLu { jour: string | null; heure: string | null }

/** Ce qui est réellement établi : dit par la personne, et cohérent avec ce qu'elle a dit. */
export function etablir(q: Quand, dits: string[], maintenant: Date): QuandLu {
  const w = versMural(maintenant); const ici = { a: w.a, m: w.m, j: w.j };
  // Les deux citations se complètent (« demain soir » + « à 8h ») : on raisonne sur leur réunion.
  const citees = [q.jour_cite, q.heure_cite].filter((c): c is string => typeof c === "string" && citationDite(c, dits));
  if (!citees.length) return { jour: null, heure: null };
  // « 30 » cité seul pour le jour : on le lit comme « le 30 » (sinon, joint à « 15h », il se perd).
  const tout = citees.map((c) => (c === q.jour_cite && /^\s*\d{1,2}(er)?\s*$/.test(c) ? `le ${c}` : c)).join(" ");
  const reperes = reperesJour(normaliser(tout), ici);
  const jour = !reperes.length ? null : q.jour ? valideJour(String(q.jour), ici, reperes) : lireJour(tout, maintenant);
  const heure = !reperesHeure(tout) ? null : q.heure ? valideHeure(String(q.heure), tout) : lireHeure(tout);
  return { jour, heure };
}

/** La question à poser quand il manque quelque chose. Phrase courte, au vouvoiement. */
export function questionManque(quoi: string, manque: { jour: boolean; heure: boolean }): string {
  if (manque.jour && manque.heure) return `${quoi} : quel jour et à quelle heure ?`;
  if (manque.jour) return `${quoi} : quel jour exactement ?`;
  return `${quoi} : à quelle heure ?`;
}
