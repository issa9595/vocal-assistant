/** Le texte d'une liste de courses, sans base : partagé par la page, l'API et la compréhension de Lumia. */

/** « lait, œufs et pain » : trois articles (« du », « des », « de l' » enlevés). Un texte vide ou trop long est écarté ; 20 articles au plus d'un coup. */
export function decouper(brut: unknown): string[] {
  // Tapé ou dicté : « lait et œufs » fait deux articles. Venu de Lumia (une liste), chaque élément est déjà un article.
  const morceaux = typeof brut === "string" ? brut.split(/[,;\n]+|\s+et\s+/i)
    : Array.isArray(brut) ? brut.filter((x): x is string => typeof x === "string").flatMap((x) => x.split(/[;\n]+/)) : [];
  return morceaux.map((x) => x.replace(/\s+/g, " ").trim().replace(/^(?:(?:du|de la|des|un|une)\s+|de l['’]\s*)/i, "")).map((x) => x.charAt(0).toUpperCase() + x.slice(1))
    .filter((x) => x.length > 0 && x.length <= 80).slice(0, 20);
}

/** « lait », « lait et œufs », « lait, œufs et pain » : pour la réponse de Lumia. */
export function enumerer(t: string[]): string {
  const m = t.map((x) => x.toLowerCase());
  return m.length <= 1 ? (m[0] ?? "") : `${m.slice(0, -1).join(", ")} et ${m[m.length - 1]}`;
}
