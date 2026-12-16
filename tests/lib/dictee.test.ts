import { describe, expect, it } from "vitest";
import { assembler, joindre, LONGUEUR_MAX } from "@/lib/dictee";

describe("assembler", () => {
  it("garde des morceaux distincts à la suite (ordinateur, Safari)", () => {
    expect(assembler(["j'ai un dîner", " samedi à 20 h"])).toBe("j'ai un dîner samedi à 20 h");
  });
  it("ne double pas un morceau qui reprend le texte d'avant (Chrome Android)", () => {
    expect(assembler(["dîner", "dîner samedi", "Dîner samedi soir"])).toBe("Dîner samedi soir");
    expect(assembler(["dîner samedi", "Dîner samedi."])).toBe("Dîner samedi.");
    expect(assembler(["dîner samedi.", "Dîner samedi soir"])).toBe("Dîner samedi soir");
  });
  it("ignore un morceau déjà présent à la fin", () => {
    expect(assembler(["acheter du pain", "du pain"])).toBe("acheter du pain");
    expect(assembler(["non", "non"])).toBe("non");
  });
  it("compare des mots entiers", () => {
    expect(assembler(["deux", "deuxième réunion"])).toBe("deux deuxième réunion");
    expect(assembler(["acheter du pain", "in"])).toBe("acheter du pain in");
  });
  it("traite pareil les deux apostrophes, les emoji et les accents décomposés", () => {
    expect(assembler(["l’agenda", "l'agenda de demain"])).toBe("l'agenda de demain");
    expect(assembler(["🎉", "🎉 fête"])).toBe("🎉 fête");
    expect(assembler(["di\u0302ner", "d\u00eener samedi"])).toBe("d\u00eener samedi");
  });
  it("tient pour égaux un trait d'union, une barre oblique et un espace", () => {
    expect(assembler(["rendez-vous", "rendez vous chez le dentiste"])).toBe("rendez vous chez le dentiste");
    expect(assembler(["le 14/11", "le 14 11 à 9 h"])).toBe("le 14 11 à 9 h");
    expect(assembler(["aujourd'hui", "Aujourd’hui à midi"])).toBe("Aujourd’hui à midi");
  });
  it("ignore les morceaux vides", () => {
    expect(assembler(["", "  ", "bonjour"])).toBe("bonjour");
    expect(assembler([])).toBe("");
  });
});

describe("joindre", () => {
  it("ajoute la dictée à la suite du texte écrit", () => {
    expect(joindre("acheter du pain", "et du lait")).toEqual({ texte: "acheter du pain et du lait", coupe: false });
    expect(joindre("", "bonjour").texte).toBe("bonjour");
    expect(joindre("bonjour", "").texte).toBe("bonjour");
  });
  it("garde les sauts de ligne tapés", () => {
    expect(joindre("courses :\n- pain\n- lait", "et des œufs").texte).toBe("courses :\n- pain\n- lait et des œufs");
  });
  it("coupe sur un espace, le signale, et ne dépasse jamais la limite du serveur", () => {
    const r = joindre("a".repeat(795), "rendez-vous chez le dentiste");
    expect(r.coupe).toBe(true);
    expect(r.texte).toBe("a".repeat(795));
    expect(joindre("a".repeat(790), "b".repeat(50)).texte.length).toBeLessThanOrEqual(LONGUEUR_MAX);
  });
  it("ne coupe jamais un emoji en deux", () => {
    const t = joindre("a".repeat(798), "🎉").texte;
    expect(t.endsWith("\ud83c")).toBe(false);
    expect(t.length).toBeLessThanOrEqual(LONGUEUR_MAX);
  });
});
