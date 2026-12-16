/**
 * Heures « murales » de Paris, quel que soit le fuseau du serveur.
 * Le modèle et l'interface parlent en heure locale ("2026-11-07T20:00") ;
 * la base stocke des instants UTC.
 */
export const FUSEAU = "Europe/Paris";

const morceaux = new Intl.DateTimeFormat("fr-FR", {
  timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

export interface Mural { a: number; m: number; j: number; h: number; mn: number }

export function versMural(d: Date): Mural {
  const p: Record<string, number> = {};
  for (const x of morceaux.formatToParts(d)) if (x.type !== "literal") p[x.type] = Number(x.value);
  return { a: p.year, m: p.month, j: p.day, h: p.hour, mn: p.minute };
}

/** Écart Paris − UTC (minutes) à l'instant donné. */
function ecart(d: Date): number {
  const w = versMural(d);
  return (Date.UTC(w.a, w.m - 1, w.j, w.h, w.mn) - Math.floor(d.getTime() / 60000) * 60000) / 60000;
}

/** "2026-11-07T20:00" (heure de Paris) vers l'instant réel. Renvoie null si illisible. */
export function depuisMural(texte: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(texte?.trim() ?? "");
  if (!m) return null;
  const naif = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let d = new Date(naif - ecart(new Date(naif)) * 60000);
  d = new Date(naif - ecart(d) * 60000); // second passage : juste autour des changements d'heure
  if (Number.isNaN(d.getTime())) return null;
  const w = versMural(d); // refuse le 31 février ou le 13e mois, que Date « corrige » en silence
  return w.a === +m[1] && w.m === +m[2] && w.j === +m[3] ? d : null;
}

const deux = (n: number) => String(n).padStart(2, "0");
export const muralTexte = (d: Date) => { const w = versMural(d); return `${w.a}-${deux(w.m)}-${deux(w.j)}T${deux(w.h)}:${deux(w.mn)}`; };
export const jourCle = (d: Date) => { const w = versMural(d); return `${w.a}-${deux(w.m)}-${deux(w.j)}`; };

/** Minuit (heure de Paris) du jour "AAAA-MM-JJ". */
export const debutJour = (cle: string) => depuisMural(`${cle}T00:00`)!;
export const ajouterJours = (cle: string, n: number) => {
  const [a, m, j] = cle.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1, j + n));
  return `${d.getUTCFullYear()}-${deux(d.getUTCMonth() + 1)}-${deux(d.getUTCDate())}`;
};

/** « 18 h », « 12 h 30 » : la forme qu'utilisent les dossiers et l'interface. */
export function heureFr(d: Date): string {
  const w = versMural(d);
  return w.mn === 0 ? `${w.h} h` : `${w.h} h ${deux(w.mn)}`;
}

export function dureeFr(minutes: number): string {
  const h = Math.floor(minutes / 60), mn = Math.round(minutes % 60);
  if (h === 0) return `${mn} min`;
  return mn === 0 ? `${h} h` : `${h} h ${deux(mn)}`;
}

const nomsJours = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
const nomsJoursLongs = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const nomsMois = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const jourSemaine = (cle: string) => { const [a, m, j] = cle.split("-").map(Number); return new Date(Date.UTC(a, m - 1, j)).getUTCDay(); };
/** Le lundi de la semaine d'un jour « AAAA-MM-JJ » (semaine du lundi au dimanche). */
export const lundiDe = (cle: string) => ajouterJours(cle, -((jourSemaine(cle) + 6) % 7));
export const jourCourt = (cle: string) => nomsJours[jourSemaine(cle)];
export const jourLong = (cle: string) => nomsJoursLongs[jourSemaine(cle)];
/** « 8 décembre », « 1er janvier » (espace insécable : la date ne se coupe pas en fin de ligne). */
export const dateLongue = (cle: string) => { const [, m, j] = cle.split("-").map(Number); return `${j === 1 ? "1er" : j}\u00a0${nomsMois[m - 1]}`; };
