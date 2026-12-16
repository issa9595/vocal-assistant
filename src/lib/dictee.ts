/**
 * Mise en forme du texte dicté, sans dépendance au navigateur (testée dans tests/lib/dictee.test.ts).
 */

/** La longueur que le serveur accepte pour une demande (api/assistant). */
export const LONGUEUR_MAX = 800;

const net = (t: string) => t.replace(/\s+/g, " ").trim();
/**
 * Les mots, pour comparer deux morceaux : sans casse, ponctuation ni différence d'apostrophe ;
 * « rendez-vous » et « rendez vous », « 14/11 » et « 14 11 » se valent.
 */
const mots = (t: string) =>
  t.normalize("NFC").toLowerCase().replace(/’/g, "'").split(/[\s\-/]+/)
    .map((w) => w.replace(/[.,;:!?…«»"“”()[\]]/g, "")).filter(Boolean);
const egaux = (a: string[], b: string[], depuis = 0) => b.every((w, i) => w === a[depuis + i]);

/**
 * Assemble les morceaux rendus par la reconnaissance vocale. Chrome sur Android renvoie souvent
 * chaque morceau en reprenant le texte d'avant (« dîner », puis « Dîner samedi. ») :
 * - un morceau qui commence par tous les mots d'avant les remplace ;
 * - un morceau déjà présent à la fin est ignoré (le prix : « non », « non » donne « non ») ;
 * - sinon il s'ajoute à la suite.
 */
export function assembler(morceaux: string[]): string {
  let texte = "";
  for (const brut of morceaux) {
    const m = net(brut);
    const avant = mots(texte), nouveaux = mots(m);
    if (!nouveaux.length) continue;
    if (!avant.length || (nouveaux.length >= avant.length && egaux(nouveaux, avant))) texte = m;
    else if (!(nouveaux.length <= avant.length && egaux(avant, nouveaux, avant.length - nouveaux.length))) texte = `${texte} ${m}`;
  }
  return texte;
}

/**
 * Ce qui est dicté s'ajoute à ce qui est déjà écrit (sauts de ligne gardés), dans la limite
 * acceptée par le serveur. Une coupe se fait sur un espace, jamais au milieu d'un caractère.
 */
export function joindre(avant: string, dit: string): { texte: string; coupe: boolean } {
  const a = avant.replace(/\s+$/, ""), d = net(dit);
  const tout = a && d ? `${a} ${d}` : a || d;
  if (tout.length <= LONGUEUR_MAX) return { texte: tout, coupe: false };
  let t = tout.slice(0, LONGUEUR_MAX);
  const espace = t.lastIndexOf(" ");
  if (espace > LONGUEUR_MAX - 40) t = t.slice(0, espace);
  return { texte: t.replace(/[\uD800-\uDBFF]$/, ""), coupe: true };
}
