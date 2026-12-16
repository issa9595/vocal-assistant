import { describe, expect, it } from "vitest";
import { lieuDit } from "@/server/gemini";

describe("le lieu d'un moment n'est gardé que s'il a été dit", () => {
  it("dit : gardé", () => {
    expect(lieuDit("12 rue Crébillon, Nantes", ["Dentiste jeudi 17h au 12 rue Crébillon à Nantes"])).toBe("12 rue Crébillon, Nantes");
    expect(lieuDit("Stade de la Beaujoire", ["match samedi 21h à la beaujoire"])).toBe("Stade de la Beaujoire");
  });
  it("inventé par le modèle : écarté", () => {
    expect(lieuDit("Cabinet dentaire", ["Dentiste jeudi 17h"])).toBeUndefined();
    expect(lieuDit("", ["n'importe quoi"])).toBeUndefined();
    expect(lieuDit(42, ["42"])).toBeUndefined();
  });
});
