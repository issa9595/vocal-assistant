/** La liste de courses : ajout à la main ou en parlant à Lumia, coché au magasin, retiré quand c'est fait. */
import { q, transaction } from "./db";
import { normaliser } from "@/lib/quand";
/** La clé de comparaison : « Œufs » et « oeufs » sont le même article (la ligature ne se décompose pas avec les accents). */
const cleArticle = (t: string) => normaliser(t.replace(/œ/gi, "oe").replace(/æ/gi, "ae"));
export { decouper, enumerer } from "@/lib/courses";

export const COURSES_MAX = 200;
export interface Article { id: string; texte: string; coche: boolean; cree: Date }

export function listerCourses(u: string): Promise<Article[]> {
  return q<Article>("SELECT id, texte, coche, cree FROM courses WHERE utilisateur = $1 ORDER BY coche, cree", [u]);
}

/**
 * Ajoute les articles qui manquent. Un article déjà sur la liste (même nom, accents et majuscules
 * ignorés) n'est pas doublé ; s'il était coché, il redevient à acheter. Sous verrou de la personne :
 * deux ajouts simultanés ne doublent rien et ne dépassent pas COURSES_MAX. Renvoie les articles ajoutés
 * ou remis, ou null si la liste est pleine.
 */
export async function ajouterCourses(u: string, textes: string[]): Promise<string[] | null> {
  if (!textes.length) return [];
  return transaction(async (c) => {
    await c.query("SELECT 1 FROM utilisateurs WHERE id = $1 FOR NO KEY UPDATE", [u]);
    const existants = (await c.query<{ id: string; texte: string; coche: boolean }>("SELECT id, texte, coche FROM courses WHERE utilisateur = $1", [u])).rows;
    const parNom = new Map(existants.map((a) => [cleArticle(a.texte), a]));
    const faits: string[] = [];
    let n = existants.length;
    for (const t of textes) {
      const cle = cleArticle(t);
      if (!cle) continue;
      const deja = parNom.get(cle);
      if (deja) {
        if (deja.coche) { await c.query("UPDATE courses SET coche = false, cree = clock_timestamp() WHERE id = $1", [deja.id]); deja.coche = false; faits.push(deja.texte); }
        continue;
      }
      if (n >= COURSES_MAX) return faits.length ? faits : null;
      await c.query("INSERT INTO courses (utilisateur, texte, cree) VALUES ($1, $2, clock_timestamp())", [u, t]);
      parNom.set(cle, { id: "", texte: t, coche: false });
      faits.push(t); n++;
    }
    return faits;
  });
}

export async function cocher(u: string, id: string, coche: boolean): Promise<boolean> {
  return (await q("UPDATE courses SET coche = $3 WHERE utilisateur = $1 AND id = $2 RETURNING 1", [u, id, coche])).length > 0;
}
export async function retirer(u: string, id: string): Promise<boolean> {
  return (await q("DELETE FROM courses WHERE utilisateur = $1 AND id = $2 RETURNING 1", [u, id])).length > 0;
}
export async function retirerCoches(u: string): Promise<number> {
  return (await q("DELETE FROM courses WHERE utilisateur = $1 AND coche RETURNING 1", [u])).length;
}

