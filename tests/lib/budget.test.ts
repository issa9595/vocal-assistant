import { describe, expect, it } from "vitest";
import { centimes, decalerMois, euros, montantDit, moisLong } from "@/lib/budget";

describe("budget : les montants", () => {
  it("lit « 45 », « 45,50 », « 45.5 € », 12.3", () => {
    expect(centimes("45")).toBe(4500);
    expect(centimes("45,50")).toBe(4550);
    expect(centimes("45.5 €")).toBe(4550);
    expect(centimes(12.3)).toBe(1230);
  });
  it("refuse vide, négatif, nul, trop de décimales, trop grand", () => {
    for (const v of ["", "-5", "0", "12,345", "abc", 100_001, null]) expect(centimes(v)).toBeNull();
  });
  it("écrit à la française", () => {
    expect(euros(4500)).toBe("45 €");
    expect(euros(4550)).toBe("45,50 €");
    expect(euros(125000)).toBe("1 250 €");
  });
  it("un montant n'est gardé que s'il a été dit", () => {
    expect(montantDit(4500, ["J'ai dépensé 45 € de courses"])).toBe(true);
    expect(montantDit(4550, ["45,50 euros au resto"])).toBe(true);
    expect(montantDit(4550, ["45 euros 50 au resto"])).toBe(true);
    expect(montantDit(125000, ["le loyer, 1 250 €"])).toBe(true);
    expect(montantDit(5000, ["J'ai fait les courses"])).toBe(false);
    expect(montantDit(4600, ["45 €"])).toBe(false);
  });
  it("les mois", () => {
    expect(decalerMois("2026-12", 1)).toBe("2027-01");
    expect(decalerMois("2026-01", -1)).toBe("2025-12");
    expect(moisLong("2026-12")).toBe("décembre 2026");
  });
});
