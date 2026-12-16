/**
 * Pannes de Gemini, sur un FAUX serveur Gemini local (aucun appel réel, aucune vraie clé).
 * Le SDK se redirige par GOOGLE_GEMINI_BASE_URL.
 */
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instructions } from "@/server/db";
import { SCHEMA } from "@/server/schema";

let serveur: Server; let mode = "lent"; let appels = 0;
beforeAll(async () => {
  serveur = createServer((req, res) => {
    appels++;
    if (mode === "lent") { setTimeout(() => { res.writeHead(200, { "Content-Type": "application/json" }); res.end("{}"); }, 3000); return; }
    if (mode === "contradiction-sante") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "signaler_contradiction", args: { fiche: 0, nature: "fait", nouveau_texte: "Est devenu cœliaque", citation: "je suis devenu cœliaque", question: "Vous m'aviez dit manger de tout : ce n'est plus le cas ?", sante: true } } }] } }] }));
      return;
    }
    if (mode === "503") { res.writeHead(503, { "Content-Type": "application/json" }); res.end('{"error":{"code":503,"message":"surcharge"}}'); return; }
    res.writeHead(400, { "Content-Type": "application/json" }); res.end('{"error":{"code":400,"message":"API key not valid"}}');
  });
  await new Promise<void>((ok) => serveur.listen(0, "127.0.0.1", ok));
  const adresse = serveur.address();
  process.env.GOOGLE_GEMINI_BASE_URL = `http://127.0.0.1:${typeof adresse === "object" && adresse ? adresse.port : 0}`;
  process.env.GEMINI_API_KEY = "CLE-FACTICE";
  process.env.GEMINI_DELAI_MS = "500";
});
afterAll(() => { serveur.close(); delete process.env.GOOGLE_GEMINI_BASE_URL; delete process.env.GEMINI_API_KEY; delete process.env.GEMINI_DELAI_MS; });

describe("comprendre() face aux pannes de Gemini", () => {
  it("un Gemini trop lent est abandonné au délai, pas au bout de plusieurs minutes", async () => {
    const { comprendre } = await import("@/server/gemini");
    mode = "lent"; appels = 0;
    const t = Date.now();
    await expect(comprendre("bonjour", new Date(), [], [])).rejects.toBeTruthy();
    expect(Date.now() - t).toBeLessThan(2500);
    expect(appels).toBe(1); // pas de nouvel essai après un délai dépassé
  });
  it("503 : un seul nouvel essai", async () => {
    const { comprendre } = await import("@/server/gemini");
    mode = "503"; appels = 0;
    await expect(comprendre("bonjour", new Date(), [], [])).rejects.toBeTruthy();
    expect(appels).toBe(2);
  });
  it("clé refusée (400) : aucun nouvel essai", async () => {
    const { comprendre, codeErreur } = await import("@/server/gemini");
    mode = "400"; appels = 0;
    const e = await comprendre("bonjour", new Date(), [], []).catch((x) => x);
    expect([codeErreur(e), appels]).toEqual([400, 1]);
  });
});

describe("santé portée par signaler_contradiction (passe 9)", () => {
  it("le drapeau santé du modèle est gardé : la mémoire le soumettra à l'accord", async () => {
    const { comprendre } = await import("@/server/gemini");
    mode = "contradiction-sante";
    const r = await comprendre("je suis devenu cœliaque", new Date(), [], [], { fiches: [{ texte: "Mange de tout", genre: "habitude", sante: false }], conflit: null, accordSante: false, attenteAccord: false });
    expect(r.memoire.contradictions).toEqual([expect.objectContaining({ fiche: 0, nature: "fait", sante: true })]);
  });
});

describe("schéma appliqué instruction par instruction", () => {
  it("chaque CREATE et ALTER est une instruction à part, sans commentaire seul", () => {
    const i = instructions(SCHEMA);
    expect(i.length).toBeGreaterThan(20);
    expect(i.every((x) => /^(CREATE|ALTER)\b/.test(x))).toBe(true);
    expect(i.some((x) => x.startsWith("CREATE UNIQUE INDEX IF NOT EXISTS fiches_cle"))).toBe(true);
  });
});
