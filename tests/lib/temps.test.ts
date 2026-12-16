import { describe, expect, it } from "vitest";
import { depuisMural, muralTexte, heureFr, dureeFr, ajouterJours } from "@/lib/temps";

describe("depuisMural", () => {
  it("passe le changement d'heure d'automne et de printemps", () => {
    expect(depuisMural("2026-10-25T01:30")!.toISOString()).toBe("2026-10-24T23:30:00.000Z"); // encore en heure d'été
    expect(depuisMural("2026-10-25T04:00")!.toISOString()).toBe("2026-10-25T03:00:00.000Z"); // déjà en heure d'hiver
    expect(depuisMural("2027-03-28T04:00")!.toISOString()).toBe("2027-03-28T02:00:00.000Z");
  });
  it("refuse les dates qui n'existent pas", () => {
    expect(depuisMural("2026-02-31T10:00")).toBeNull();
    expect(depuisMural("2026-13-01T10:00")).toBeNull();
    expect(depuisMural("demain 14h")).toBeNull();
  });
  it("aller-retour stable", () => { expect(muralTexte(depuisMural("2026-12-31T23:45")!)).toBe("2026-12-31T23:45"); });
});

describe("formats", () => {
  it("écrit les heures et durées à la française", () => {
    expect(heureFr(depuisMural("2026-11-07T20:00")!)).toBe("20 h");
    expect(heureFr(depuisMural("2026-11-07T12:30")!)).toBe("12 h 30");
    expect(dureeFr(75)).toBe("1 h 15");
    expect(dureeFr(20)).toBe("20 min");
  });
  it("ajoute des jours en passant les mois", () => { expect(ajouterJours("2026-11-30", 1)).toBe("2026-12-01"); });
});
