/** Le budget, sans base : catégories, montants en centimes, lecture d'un montant dit. Partagé par la page, l'API et Lumia. */

export const CATEGORIES = ["courses", "maison", "transport", "sorties", "sante", "loisirs", "vetements", "autre"] as const;
export type Categorie = (typeof CATEGORIES)[number];
export const NOMS_CATEGORIES: Record<Categorie, string> = {
  courses: "Courses", maison: "Maison", transport: "Transport", sorties: "Sorties et restaurants",
  sante: "Santé", loisirs: "Loisirs", vetements: "Vêtements", autre: "Autre",
};
export const estCategorie = (v: unknown): v is Categorie => CATEGORIES.includes(v as Categorie);
/** Une dépense au plus : 100 000 € (au-delà, c'est une faute de frappe ou de dictée). */
export const MONTANT_MAX_CTS = 10_000_000;

/** « 45 », « 45,50 », « 45.5 € », 45.5 : des centimes. null si illisible, nul, négatif ou trop grand. */
export function centimes(v: unknown): number | null {
  const t = typeof v === "number" ? String(v) : typeof v === "string" ? v.replace(/\s|€|eur(os?)?/gi, "").replace(",", ".") : "";
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const c = Math.round(Number(t) * 100);
  return c > 0 && c <= MONTANT_MAX_CTS ? c : null;
}

/** « 45 € », « 45,50 € », « 1 250 € » (espaces insécables, comme en français). */
export function euros(cts: number): string {
  const e = Math.floor(Math.abs(cts) / 100), c = Math.abs(cts) % 100;
  const entier = String(e).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${cts < 0 ? "−" : ""}${entier}${c ? `,${String(c).padStart(2, "0")}` : ""} €`;
}

/**
 * Le montant donné par le modèle n'est gardé que si la personne l'a dit : un nombre de ses messages
 * vaut ce montant (« 45 », « 45,50 », « 45 euros 50 »). Un montant deviné n'entre jamais dans le budget.
 */
export function montantDit(cts: number, dits: string[]): boolean {
  const t = dits.join(" ");
  const nombres = [...t.matchAll(/(\d[\d\s  ]*)(?:[.,](\d{1,2}))?(?:\s*(?:€|euros?)\s*(\d{1,2})\b)?/gi)]
    .map((m) => Number(m[1].replace(/\D/g, "")) * 100 + Number((m[2] ?? m[3] ?? "0").padEnd(2, "0")));
  return nombres.includes(cts);
}

/** « 2026-12 » : le mois civil d'une date « AAAA-MM-JJ ». */
export const moisDe = (jour: string) => jour.slice(0, 7);
const NOMS_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « décembre 2026 » */
export const moisLong = (mois: string) => `${NOMS_MOIS[Number(mois.slice(5, 7)) - 1]} ${mois.slice(0, 4)}`;
/** Le mois d'avant ou d'après : « 2026-12 » + 1 = « 2027-01 ». */
export function decalerMois(mois: string, n: number): string {
  const a = Number(mois.slice(0, 4)), m = Number(mois.slice(5, 7)) - 1 + n;
  const d = new Date(Date.UTC(a, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
