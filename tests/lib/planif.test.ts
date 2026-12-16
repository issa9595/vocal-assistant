import { describe, expect, it } from "vitest";
import { placerEtapes } from "@/lib/planif";
import { depuisMural, muralTexte } from "@/lib/temps";

const m = (t: string) => depuisMural(t)!;

describe("temps", () => {
  it("lit l'heure de Paris, hiver comme été", () => {
    expect(m("2026-11-07T20:00").toISOString()).toBe("2026-11-07T19:00:00.000Z");
    expect(m("2026-07-01T20:00").toISOString()).toBe("2026-07-01T18:00:00.000Z");
    expect(muralTexte(m("2026-11-07T20:00"))).toBe("2026-11-07T20:00");
  });
});

describe("placerEtapes", () => {
  const maintenant = m("2026-11-04T09:41");
  const echeance = m("2026-11-07T20:00");
  const match = { debut: m("2026-11-07T14:00"), fin: m("2026-11-07T15:30") };

  it("place à rebours, avant l'échéance, sans toucher au rendez-vous existant", () => {
    const r = placerEtapes(
      [
        { titre: "Récupérer les courses", duree_min: 30 },
        { titre: "Préparer le dessert", duree_min: 45, delai_apres_min: 120 },
        { titre: "Cuisiner, mettre la table", duree_min: 75 },
      ],
      echeance, [match], maintenant,
    );
    expect(r.every((e) => e.place)).toBe(true);
    const fins = r.map((e) => new Date(e.fin).getTime());
    const debuts = r.map((e) => new Date(e.debut).getTime());
    for (let i = 0; i < r.length - 1; i++) expect(fins[i]).toBeLessThanOrEqual(debuts[i + 1]);
    expect(fins[2]).toBeLessThanOrEqual(echeance.getTime());
    for (const e of r) {
      const chevauche = new Date(e.debut) < match.fin && new Date(e.fin) > match.debut;
      expect(chevauche).toBe(false);
    }
    // le dessert doit refroidir 2 h avant l'étape suivante
    expect(debuts[2] - fins[1]).toBeGreaterThanOrEqual(120 * 60_000);
  });

  it("ne place jamais la nuit", () => {
    const r = placerEtapes([{ titre: "Préparer", duree_min: 60 }], m("2026-11-05T07:30"), [], m("2026-11-04T23:00"));
    expect(r[0].place).toBe(false);
    expect(r[0].debut).toBe(""); // aucune heure inventée
  });

  it("refuse de placer dans le passé ou dans le quart d'heure", () => {
    const r = placerEtapes([{ titre: "Tout de suite", duree_min: 20 }], m("2026-11-04T09:50"), [], maintenant);
    expect(r[0].place).toBe(false);
  });
});

describe("garde-fous du placement", () => {
  it("ignore un délai négatif renvoyé par le modèle : rien après l'échéance, ordre gardé", () => {
    const echeance = m("2026-11-07T20:00");
    const r = placerEtapes([{ titre: "A", duree_min: 30, delai_apres_min: -600 }, { titre: "B", duree_min: 30 }], echeance, [], m("2026-11-04T09:41"));
    expect(new Date(r[0].fin).getTime()).toBeLessThanOrEqual(new Date(r[1].debut).getTime());
    expect(new Date(r[1].fin).getTime()).toBeLessThanOrEqual(echeance.getTime());
  });
});
