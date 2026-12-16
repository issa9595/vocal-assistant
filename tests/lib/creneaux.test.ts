import { describe, expect, it } from "vitest";
import { creneauxLibres } from "@/lib/planif";
import { checkRateLimit, rendre } from "@/lib/rate-limit";

const h = (heure: number, minute = 0) => new Date(2026, 3, 15, heure, minute);
const H = 3_600_000;

describe("creneauxLibres", () => {
  it("rien de pris : toute la plage est libre", () => {
    expect(creneauxLibres([], h(8), h(18))).toEqual([{ debut: h(8), fin: h(18) }]);
  });
  it("un rendez-vous au milieu coupe la plage en deux", () => {
    expect(creneauxLibres([{ debut: h(12), fin: h(13) }], h(8), h(18))).toEqual([{ debut: h(8), fin: h(12) }, { debut: h(13), fin: h(18) }]);
  });
  it("des rendez-vous qui se chevauchent ne font qu'un trou", () => {
    const pris = [{ debut: h(10), fin: h(12) }, { debut: h(11), fin: h(13) }];
    expect(creneauxLibres(pris, h(8), h(18))).toEqual([{ debut: h(8), fin: h(10) }, { debut: h(13), fin: h(18) }]);
  });
  it("ignore ce qui est hors plage et garde l'ordre même si l'entrée est en désordre", () => {
    const pris = [{ debut: h(15), fin: h(16) }, { debut: h(6), fin: h(7) }, { debut: h(9), fin: h(10) }];
    expect(creneauxLibres(pris, h(8), h(18))).toEqual([{ debut: h(8), fin: h(9) }, { debut: h(10), fin: h(15) }, { debut: h(16), fin: h(18) }]);
  });
  it("écarte les créneaux trop courts", () => {
    const pris = [{ debut: h(8, 30), fin: h(9) }, { debut: h(9, 30), fin: h(17) }];
    expect(creneauxLibres(pris, h(8), h(18), H)).toEqual([{ debut: h(17), fin: h(18) }]);
  });
});

describe("rendre", () => {
  it("une unité rendue libère une place, sans descendre sous zéro", () => {
    const cle = `essai:${Math.random()}`;
    const o = { limit: 2, windowMs: 60_000 };
    checkRateLimit(cle, o); checkRateLimit(cle, o);
    expect(checkRateLimit(cle, o).allowed).toBe(false);
    rendre(cle); rendre(cle); rendre(cle); rendre(cle);
    expect(checkRateLimit(cle, o).allowed).toBe(true);
    expect(checkRateLimit(cle, o).allowed).toBe(true);
    expect(checkRateLimit(cle, o).allowed).toBe(false);
  });
});
