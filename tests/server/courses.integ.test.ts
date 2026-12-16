/** Liste de courses : pas de doublon, un article coché revient, la limite tient, tout part avec le compte. Vraie base. */
import { describe, expect, it } from "vitest";

const actif = process.env.LUMIA_TEST_DB === "1" && !!process.env.DATABASE_URL;

describe.skipIf(!actif)("liste de courses", async () => {
  const { q } = await import("@/server/db");
  const c = await import("@/server/courses");
  const membre = async () => (await q<{ id: string }>("INSERT INTO utilisateurs (email, prenom, mdp_hash) VALUES ($1,'Courses','x') RETURNING id", [`courses-${Date.now()}-${Math.random()}@essai.test`]))[0].id;

  it("n'ajoute pas deux fois le même article (accents et majuscules ignorés)", async () => {
    const u = await membre();
    expect(await c.ajouterCourses(u, ["Œufs", "Lait"])).toEqual(["Œufs", "Lait"]);
    expect(await c.ajouterCourses(u, ["oeufs", "LAIT", "Pain"])).toEqual(["Pain"]);
    expect((await c.listerCourses(u)).map((a) => a.texte)).toEqual(["Œufs", "Lait", "Pain"]);
  });

  it("un article coché redemandé redevient à acheter ; « retirer les cochés » ne touche qu'eux", async () => {
    const u = await membre();
    await c.ajouterCourses(u, ["Beurre", "Farine", "Sucre"]);
    const [beurre, farine] = await c.listerCourses(u);
    await c.cocher(u, beurre.id, true); await c.cocher(u, farine.id, true);
    expect(await c.ajouterCourses(u, ["beurre"])).toEqual(["Beurre"]);
    expect(await c.retirerCoches(u)).toBe(1);
    expect((await c.listerCourses(u)).map((a) => a.texte).sort()).toEqual(["Beurre", "Sucre"]);
  });

  it("on ne coche ni ne retire l'article d'un autre compte", async () => {
    const a = await membre(), b = await membre();
    await c.ajouterCourses(a, ["Café"]);
    const [cafe] = await c.listerCourses(a);
    expect(await c.cocher(b, cafe.id, true)).toBe(false);
    expect(await c.retirer(b, cafe.id)).toBe(false);
    expect((await c.listerCourses(a))[0].coche).toBe(false);
  });

  it("deux ajouts simultanés ne dépassent pas la limite ; liste pleine = null", async () => {
    const u = await membre();
    await q("INSERT INTO courses (utilisateur, texte) SELECT $1, 'Article ' || g FROM generate_series(1, $2::int - 1) g", [u, c.COURSES_MAX]);
    const [x, y] = await Promise.all([c.ajouterCourses(u, ["Dernier A"]), c.ajouterCourses(u, ["Dernier B"])]);
    expect([x, y].filter((r) => r === null).length).toBe(1);
    expect((await c.listerCourses(u)).length).toBe(c.COURSES_MAX);
  });

  it("supprimer le compte supprime sa liste", async () => {
    const u = await membre();
    await c.ajouterCourses(u, ["Riz"]);
    await q("DELETE FROM utilisateurs WHERE id = $1", [u]);
    expect((await q("SELECT 1 FROM courses WHERE utilisateur = $1", [u])).length).toBe(0);
  });
});
