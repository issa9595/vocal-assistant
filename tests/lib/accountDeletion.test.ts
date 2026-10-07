import { describe, it, expect } from "vitest";
import { matchesConfirmation } from "@/lib/accountDeletion";

const EMAIL = "issa.madayev@example.com";

describe("matchesConfirmation", () => {
  it("accepte l'adresse exacte", () => {
    expect(matchesConfirmation(EMAIL, EMAIL)).toBe(true);
  });

  it("refuse une autre adresse", () => {
    expect(matchesConfirmation("autre@example.com", EMAIL)).toBe(false);
  });

  it("tolère les espaces autour de la saisie", () => {
    expect(matchesConfirmation(`  ${EMAIL}  `, EMAIL)).toBe(true);
  });

  it("ignore la casse", () => {
    expect(matchesConfirmation(EMAIL.toUpperCase(), EMAIL)).toBe(true);
  });

  it("refuse une saisie vide", () => {
    expect(matchesConfirmation("", EMAIL)).toBe(false);
    expect(matchesConfirmation("   ", EMAIL)).toBe(false);
  });

  it("refuse une adresse seulement préfixe de l'attendue", () => {
    expect(matchesConfirmation("issa.madayev@example.co", EMAIL)).toBe(false);
  });

  it("refuse tout quand l'adresse attendue est absente", () => {
    expect(matchesConfirmation("", "")).toBe(false);
    expect(matchesConfirmation("n'importe quoi", "")).toBe(false);
  });
});
