/** Mémoire rangée, étape A : les thèmes et le profil rangé que reçoit le modèle. */
import { describe, expect, it } from "vitest";
import { fichesRangees, themeDe } from "@/server/gemini";

describe("themeDe", () => {
  it("un thème connu est gardé", () => expect(themeDe("sport", false)).toBe("sport"));
  it("un thème inconnu devient « autre »", () => expect(themeDe("cuisine", false)).toBe("autre"));
  it("une fiche de santé est toujours du thème santé", () => expect(themeDe("sport", true)).toBe("sante"));
  it("« sante » sans être marquée santé ne passe pas", () => expect(themeDe("sante", false)).toBe("autre"));
});

describe("fichesRangees", () => {
  const fiches = [
    { genre: "personne", theme: "famille" as const, texte: "Léa est sa sœur", sante: false },
    { genre: "habitude", theme: "sport" as const, texte: "Court le mardi soir", sante: false },
    { genre: "contrainte", theme: "sante" as const, texte: "Allergique aux cacahuètes", sante: true },
    { genre: "personne", theme: "famille" as const, texte: "Tom est son fils", sante: false },
  ];
  const t = fichesRangees(fiches);
  it("ouvre sur un sommaire par thème", () => expect(t.split("\n")[0]).toBe("Sommaire : Famille et proches (2), Sport (1), Santé (1)."));
  it("chaque fiche garde son numéro d'origine", () => {
    expect(t).toContain("0. [personne] Léa est sa sœur");
    expect(t).toContain("3. [personne] Tom est son fils");
    expect(t).toContain("2. [contrainte, santé] Allergique aux cacahuètes");
  });
  it("toutes les fiches sont montrées", () => expect(t.match(/^\d+\. /gm)?.length).toBe(4));
  it("les fiches d'un même thème sont ensemble", () => expect(t.indexOf("3. [personne]")).toBeLessThan(t.indexOf("## Sport")));
  it("sans thème : rangée dans « Autre »", () => expect(fichesRangees([{ genre: "fait", texte: "A un chat", sante: false }])).toContain("## Autre :\n0. [fait] A un chat"));
  it("aucune fiche", () => expect(fichesRangees([])).toBe("(rien encore)"));
});
