/** Les dépenses dites à Lumia ou notées à la main, et le budget du mois (mois civil). */
import { q } from "./db";
import type { Categorie } from "@/lib/budget";

export interface Depense { id: string; montant_cts: number; categorie: Categorie; libelle: string | null; jour: string; cree: Date }
export interface NouvelleDepense { montant_cts: number; categorie: Categorie; libelle: string | null; jour: string }
/** Pas plus de 2 000 dépenses par mois : au-delà, c'est un envoi en boucle. */
const MAX_MOIS = 2000;

export async function ajouterDepenses(u: string, d: NouvelleDepense[]): Promise<number> {
  let n = 0;
  for (const x of d.slice(0, 10)) {
    const r = await q(`INSERT INTO depenses (utilisateur, montant_cts, categorie, libelle, jour)
      SELECT $1,$2,$3,$4,$5::date WHERE (SELECT count(*) FROM depenses WHERE utilisateur = $1 AND date_trunc('month', jour) = date_trunc('month', $5::date)) < ${MAX_MOIS}
      RETURNING 1`, [u, x.montant_cts, x.categorie, x.libelle, x.jour]);
    n += r.length;
  }
  return n;
}

/** Les dépenses d'un mois (« 2026-12 »), les plus récentes d'abord. */
export function depensesDuMois(u: string, mois: string): Promise<Depense[]> {
  return q<Depense>(`SELECT id, montant_cts, categorie, libelle, to_char(jour, 'YYYY-MM-DD') AS jour, cree FROM depenses
    WHERE utilisateur = $1 AND jour >= ($2 || '-01')::date AND jour < (($2 || '-01')::date + interval '1 month') ORDER BY jour DESC, cree DESC`, [u, mois]);
}

export async function totalDuMois(u: string, mois: string): Promise<number> {
  return (await q<{ t: number }>(`SELECT coalesce(sum(montant_cts), 0)::int AS t FROM depenses
    WHERE utilisateur = $1 AND jour >= ($2 || '-01')::date AND jour < (($2 || '-01')::date + interval '1 month')`, [u, mois]))[0].t;
}

export async function budgetMensuel(u: string): Promise<number | null> {
  return (await q<{ b: number | null }>("SELECT budget_mois_cts AS b FROM utilisateurs WHERE id = $1", [u]))[0]?.b ?? null;
}
export async function fixerBudget(u: string, cts: number | null): Promise<void> {
  await q("UPDATE utilisateurs SET budget_mois_cts = $2 WHERE id = $1", [u, cts]);
}
export async function retirerDepense(u: string, id: string): Promise<boolean> {
  return (await q("DELETE FROM depenses WHERE utilisateur = $1 AND id = $2 RETURNING 1", [u, id])).length > 0;
}
