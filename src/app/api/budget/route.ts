import { erreur, limite, lireJson, ok, protege } from "@/server/http";
import { ajouterDepenses, budgetMensuel, depensesDuMois, fixerBudget } from "@/server/budget";
import { CATEGORIES, centimes, estCategorie, moisDe } from "@/lib/budget";
import { jourCle } from "@/lib/temps";

/** Le mois demandé (« 2026-12 », par défaut le mois en cours) : budget, total, total par catégorie, dépenses. */
export const GET = protege(async (req, u) => {
  const mois = req.nextUrl.searchParams.get("mois") ?? moisDe(jourCle(new Date()));
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mois)) return erreur("Mois illisible.");
  const [depenses, budget] = await Promise.all([depensesDuMois(u.id, mois), budgetMensuel(u.id)]);
  const parCategorie = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
  for (const d of depenses) parCategorie[d.categorie] = (parCategorie[d.categorie] ?? 0) + d.montant_cts;
  return ok({ mois, budget, total: depenses.reduce((s, d) => s + d.montant_cts, 0), parCategorie, depenses });
});

/** Noter une dépense à la main. Le jour : aujourd'hui par défaut, jamais dans le futur. */
export const POST = protege(async (req, u) => {
  const trop = limite(`depense:${u.id}`, 60, 60_000); if (trop) return trop;
  const c = await lireJson<{ montant?: unknown; categorie?: unknown; libelle?: unknown; jour?: unknown }>(req);
  const cts = centimes(c?.montant);
  if (!cts) return erreur("Indiquez un montant, par exemple 12,50.");
  if (!estCategorie(c?.categorie)) return erreur("Choisissez une catégorie.");
  const aujourdhui = jourCle(new Date());
  const jour = typeof c?.jour === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c.jour) ? c.jour : aujourdhui;
  if (jour > aujourdhui) return erreur("Une dépense ne peut pas être dans le futur.");
  const libelle = typeof c?.libelle === "string" ? c.libelle.replace(/\s+/g, " ").trim().slice(0, 80) || null : null;
  if (!(await ajouterDepenses(u.id, [{ montant_cts: cts, categorie: c.categorie, libelle, jour }]))) return erreur("Trop de dépenses ce mois-ci.", 409);
  return ok({ ok: true }, 201);
});

/** Le budget du mois civil (vide = pas de budget). */
export const PUT = protege(async (req, u) => {
  const c = await lireJson<{ budget?: unknown }>(req);
  if (c?.budget === null || c?.budget === "") { await fixerBudget(u.id, null); return ok({ budget: null }); }
  const cts = centimes(c?.budget);
  if (!cts) return erreur("Indiquez un montant, par exemple 800.");
  await fixerBudget(u.id, cts);
  return ok({ budget: cts });
});
