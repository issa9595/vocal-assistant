import { describe, expect, it } from "vitest";
import { decouper, enumerer } from "@/lib/courses";

describe("liste de courses : le texte", () => {
  it("« du lait, des œufs et de l'eau » fait trois articles, sans les articles du français", () => {
    expect(decouper("du lait, des œufs et de l'eau")).toEqual(["Lait", "Œufs", "Eau"]);
  });
  it("une liste venue de Lumia garde « sel et poivre » en un article", () => {
    expect(decouper(["sel et poivre", "6 œufs"])).toEqual(["Sel et poivre", "6 œufs"]);
  });
  it("vide, trop long ou pas du texte : écarté ; 20 articles au plus", () => {
    expect(decouper("  ,, ")).toEqual([]);
    expect(decouper(42)).toEqual([]);
    expect(decouper("x".repeat(81))).toEqual([]);
    expect(decouper(Array.from({ length: 30 }, (_, i) => `a${i}`)).length).toBe(20);
  });
  it("la phrase de Lumia : « lait, œufs et pain »", () => {
    expect(enumerer(["Lait"])).toBe("lait");
    expect(enumerer(["Lait", "Œufs", "Pain"])).toBe("lait, œufs et pain");
  });
});
