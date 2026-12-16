import { describe, expect, it } from "vitest";
import { corrigerEtape, refusEtape, type ContenuPlan } from "@/server/propositions";

const plan: ContenuPlan = {
  echeance: { titre: "Dîner", debut: "2026-11-07T19:00:00.000Z", fin: "2026-11-07T21:00:00.000Z" },
  etapes: [
    { titre: "Courses", debut: "2026-11-07T09:00:00.000Z", fin: "2026-11-07T09:30:00.000Z", duree_min: 30, place: true },
    { titre: "Dessert", debut: "2026-11-07T15:00:00.000Z", fin: "2026-11-07T15:45:00.000Z", duree_min: 45, place: true },
  ],
};
const avant = new Date("2026-11-05T10:00:00Z");

describe("corrigerEtape", () => {
  it("accepte une heure libre avant l'échéance", () => {
    const r = corrigerEtape(plan, 0, new Date("2026-11-07T10:00:00Z"), avant);
    expect(r?.etapes[0].debut).toBe("2026-11-07T10:00:00.000Z");
    expect(r?.etapes[0].fin).toBe("2026-11-07T10:30:00.000Z");
  });
  it("refuse le passé, le chevauchement et l'après-échéance", () => {
    expect(corrigerEtape(plan, 0, new Date("2026-11-04T10:00:00Z"), avant)).toBeNull();
    expect(corrigerEtape(plan, 0, new Date("2026-11-07T15:20:00Z"), avant)).toBeNull();
    expect(corrigerEtape(plan, 1, new Date("2026-11-07T18:30:00Z"), avant)).toBeNull();
    expect(corrigerEtape(plan, 5, new Date("2026-11-07T10:00:00Z"), avant)).toBeNull();
  });
  it("dit pourquoi une heure est refusée", () => {
    expect(refusEtape(plan, 0, new Date("2026-11-04T10:00:00Z"), avant)).toMatch(/déjà passée/);
    expect(refusEtape(plan, 0, new Date("2026-11-07T10:00:00Z"), avant)).toBeNull();
    expect(refusEtape(plan, 5, new Date("2026-11-07T10:00:00Z"), avant)).toMatch(/n'existe plus/);
    expect(refusEtape(plan, 0, new Date("2026-11-07T15:20:00Z"), avant)).toBe("Elle tomberait sur « Dessert ».");
    expect(refusEtape(plan, 1, new Date("2026-11-07T18:30:00Z"), avant)).toBe("Elle finirait après le début de « Dîner » (20 h).");
  });
});
