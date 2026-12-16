/** Budget : total du mois civil, chacun ses dépenses, retrait. Vraie base. */
import { describe, expect, it } from "vitest";

const actif = process.env.LUMIA_TEST_DB === "1" && !!process.env.DATABASE_URL;

describe.skipIf(!actif)("budget", async () => {
  const { q } = await import("@/server/db");
  const b = await import("@/server/budget");
  const membre = async () => (await q<{ id: string }>("INSERT INTO utilisateurs (email, prenom, mdp_hash) VALUES ($1,'Budget','x') RETURNING id", [`budget-${Date.now()}-${Math.random()}@essai.test`]))[0].id;

  it("le total compte le mois civil seulement", async () => {
    const u = await membre();
    await b.ajouterDepenses(u, [
      { montant_cts: 4550, categorie: "courses", libelle: "Leclerc", jour: "2026-11-30" },
      { montant_cts: 1200, categorie: "sorties", libelle: null, jour: "2026-12-01" },
      { montant_cts: 800, categorie: "transport", libelle: null, jour: "2026-12-31" },
      { montant_cts: 999, categorie: "autre", libelle: null, jour: "2027-01-01" },
    ]);
    expect(await b.totalDuMois(u, "2026-12")).toBe(2000);
    expect(await b.totalDuMois(u, "2026-11")).toBe(4550);
    expect((await b.depensesDuMois(u, "2026-12")).map((d) => d.jour)).toEqual(["2026-12-31", "2026-12-01"]);
  });

  it("le budget du mois se fixe et se retire", async () => {
    const u = await membre();
    expect(await b.budgetMensuel(u)).toBeNull();
    await b.fixerBudget(u, 80000);
    expect(await b.budgetMensuel(u)).toBe(80000);
    await b.fixerBudget(u, null);
    expect(await b.budgetMensuel(u)).toBeNull();
  });

  it("on ne retire pas la dépense d'un autre ; la sienne, oui ; tout part avec le compte", async () => {
    const a = await membre(), x = await membre();
    await b.ajouterDepenses(a, [{ montant_cts: 500, categorie: "courses", libelle: null, jour: "2026-12-02" }]);
    const [d] = await b.depensesDuMois(a, "2026-12");
    expect(await b.retirerDepense(x, d.id)).toBe(false);
    expect(await b.retirerDepense(a, d.id)).toBe(true);
    await b.ajouterDepenses(a, [{ montant_cts: 500, categorie: "courses", libelle: null, jour: "2026-12-02" }]);
    await q("DELETE FROM utilisateurs WHERE id = $1", [a]);
    expect((await q("SELECT 1 FROM depenses WHERE utilisateur = $1", [a])).length).toBe(0);
  });
});
