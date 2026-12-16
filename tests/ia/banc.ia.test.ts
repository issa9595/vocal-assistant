/**
 * Banc de compréhension : de vraies phrases envoyées au VRAI modèle Gemini.
 * Ne tourne que si LUMIA_BANC_IA=1 et GEMINI_API_KEY sont posés (jamais en CI, il coûte des appels).
 *   LUMIA_BANC_IA=1 GEMINI_API_KEY=… npx vitest run tests/ia --reporter=verbose
 * Chaque cas est joué REPETITIONS fois : le modèle n'est pas déterministe, un cas ne passe que s'il
 * passe à chaque fois.
 */
import { appendFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { comprendre, type Comprehension } from "@/server/gemini";
import { CAS, REPETITIONS, MAINTENANT, AGENDA, juger } from "./cas";

const PAUSE_MS = Number(process.env.LUMIA_BANC_PAUSE_MS ?? 4500);
/** Le détail va dans un fichier : vitest découpe et mélange la console des tests. */
const SORTIE = process.env.LUMIA_BANC_SORTIE ?? "banc-ia.txt";

const actif = process.env.LUMIA_BANC_IA === "1" && !!process.env.GEMINI_API_KEY;

describe.skipIf(!actif)("banc IA (vrai modèle)", () => {
  const bilan: { nom: string; ok: number; total: number; vu: string[] }[] = [];
  if (actif) writeFileSync(SORTIE, `Banc IA ${new Date().toISOString()}, modèle ${process.env.GEMINI_MODEL || "gemini-3.5-flash-lite"}, ${REPETITIONS} essais par cas\n`);

  const filtre = process.env.LUMIA_BANC_FILTRE ? new RegExp(process.env.LUMIA_BANC_FILTRE, "i") : null;
  for (const c of CAS.filter((x) => !filtre || filtre.test(x.nom))) {
    it(c.nom, async () => {
      const vu: string[] = [];
      let ok = 0;
      for (let i = 0; i < REPETITIONS; i++) {
        let it: Comprehension;
        if (vu.length || bilan.length) await new Promise((r) => setTimeout(r, PAUSE_MS)); // 15 appels/minute en offre gratuite
        try { it = await comprendre(c.texte, MAINTENANT, AGENDA, c.historique ?? [], c.profil); }
        catch (e) { vu.push(`ERREUR ${(e as Error).message.slice(0, 80)}`); continue; }
        const r = juger(c, it);
        vu.push(`${r.ok ? "ok" : "KO"} ${r.resume}`);
        if (r.ok) ok++;
      }
      bilan.push({ nom: c.nom, ok, total: REPETITIONS, vu });
      appendFileSync(SORTIE, `[${ok}/${REPETITIONS}] ${c.nom}\n  « ${c.texte} »\n  ${vu.join("\n  ")}\n`);
      expect.soft(ok).toBe(REPETITIONS);
    }, 300_000);
  }

  it("bilan", () => {
    const tot = bilan.reduce((s, b) => s + b.total, 0);
    const ok = bilan.reduce((s, b) => s + b.ok, 0);
    appendFileSync(SORTIE, `=== BILAN ${ok}/${tot} réponses justes, ${bilan.filter((b) => b.ok === b.total).length}/${bilan.length} cas tenus ===\n`);
  });
});
