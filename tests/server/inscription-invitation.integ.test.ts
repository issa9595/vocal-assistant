/**
 * Inscription sur invitation : la VRAIE route POST /api/auth/inscription contre la vraie base.
 * Un code ne sert qu'une fois, même envoyé deux fois au même instant ; un compte refusé ne le consomme pas.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: () => ({ allowed: true, remaining: 99, retryAfterSeconds: 0 }) }));
vi.mock("@/server/auth", async (orig) => ({ ...(await orig<object>()), ouvrirSession: async () => {} }));

const actif = process.env.LUMIA_TEST_DB === "1" && !!process.env.DATABASE_URL;

describe.skipIf(!actif)("inscription sur invitation", async () => {
  const { q } = await import("@/server/db");
  const { POST } = await import("@/app/api/auth/inscription/route");
  const { empreinteCode, normaliserCode } = await import("@/server/invitations");

  const inscrire = async (corps: Record<string, unknown>) => {
    const req = new NextRequest("https://lumia.test/api/auth/inscription", { method: "POST", headers: { origin: "https://lumia.test", "x-forwarded-host": "lumia.test", "content-type": "application/json" }, body: JSON.stringify({ prenom: "Essai", mdp: "motdepasse-assez-long", accord: true, ...corps }) });
    const r = await POST(req);
    return { statut: r.status, corps: (await r.json()) as { erreur?: string } };
  };
  const inviter = async (code: string, expire = "now() + interval '30 days'") => {
    await q(`INSERT INTO invitations (code_hash, note, expire) VALUES ($1, 'essai', ${expire})`, [empreinteCode(normaliserCode(code))]);
  };
  const comptes = async (email: string) => (await q("SELECT 1 FROM utilisateurs WHERE lower(email) = $1", [email])).length;

  beforeEach(async () => {
    await q("DELETE FROM utilisateurs WHERE email LIKE '%@invitation.test'");
    await q("DELETE FROM invitations WHERE note = 'essai'");
  });

  it("des champs qui ne sont pas du texte : refus propre, pas d'erreur 500", async () => {
    await inviter("9ABC-DEFG-HJKM");
    expect((await inscrire({ email: "j@invitation.test", code: "9ABC-DEFG-HJKM", prenom: 5 })).statut).toBe(400);
    expect((await inscrire({ email: ["j@invitation.test"], code: "9ABC-DEFG-HJKM" })).statut).toBe(400);
    expect((await inscrire({ email: "j@invitation.test", code: { x: 1 } })).statut).toBe(400);
    expect((await inscrire({ email: "j@invitation.test", code: "9ABC-DEFG-HJKM", mdp: 12345678901 })).statut).toBe(400);
  });

  it("refuse sans code, et un code mal formé", async () => {
    expect((await inscrire({ email: "a@invitation.test" })).statut).toBe(400);
    expect((await inscrire({ email: "a@invitation.test", code: "ABCD" })).statut).toBe(403);
    expect(await comptes("a@invitation.test")).toBe(0);
  });

  it("un code valable crée le compte, une seule fois ; saisie en minuscules et sans tirets acceptée", async () => {
    await inviter("ABCD-EFGH-JKMN");
    expect((await inscrire({ email: "b@invitation.test", code: "abcd efgh jkmn" })).statut).toBe(201);
    const [inv] = await q<{ utilise_le: Date | null }>("SELECT utilise_le FROM invitations WHERE note = 'essai'");
    expect(inv.utilise_le).not.toBeNull();
    const encore = await inscrire({ email: "c@invitation.test", code: "ABCD-EFGH-JKMN" });
    expect(encore.statut).toBe(403);
    expect(await comptes("c@invitation.test")).toBe(0);
  });

  it("un code inconnu ou expiré est refusé, sans créer de compte", async () => {
    expect((await inscrire({ email: "d@invitation.test", code: "ZZZZ-ZZZZ-ZZZZ" })).statut).toBe(403);
    await inviter("PQRS-TUVW-XYZ2", "now() - interval '1 minute'");
    expect((await inscrire({ email: "d@invitation.test", code: "PQRS-TUVW-XYZ2" })).statut).toBe(403);
    expect(await comptes("d@invitation.test")).toBe(0);
  });

  it("une adresse déjà inscrite ne consomme pas le code", async () => {
    await inviter("2345-6789-ABCD");
    await inviter("3456-789A-BCDE");
    expect((await inscrire({ email: "e@invitation.test", code: "2345-6789-ABCD" })).statut).toBe(201);
    expect((await inscrire({ email: "e@invitation.test", code: "3456-789A-BCDE" })).statut).toBe(409);
    const libres = await q("SELECT 1 FROM invitations WHERE note = 'essai' AND utilise_le IS NULL");
    expect(libres.length).toBe(1);
  });

  it("un faux code ne révèle pas qu'une adresse a déjà un compte", async () => {
    await inviter("6789-ABCD-EFGH");
    expect((await inscrire({ email: "i@invitation.test", code: "6789-ABCD-EFGH" })).statut).toBe(201);
    expect((await inscrire({ email: "i@invitation.test", code: "ZZZZ-ZZZZ-ZZZZ" })).statut).toBe(403);
    expect((await inscrire({ email: "inconnue@invitation.test", code: "ZZZZ-ZZZZ-ZZZZ" })).statut).toBe(403);
  });

  it("la purge efface les invitations expirées jamais servies", async () => {
    const { purgerInvitations } = await import("@/server/invitations");
    await inviter("789A-BCDE-FGHJ", "now() - interval '1 minute'");
    await inviter("89AB-CDEF-GHJK");
    expect(await purgerInvitations()).toBeGreaterThanOrEqual(1);
    const reste = await q<{ n: number }>("SELECT count(*)::int AS n FROM invitations WHERE note = 'essai'");
    expect(reste[0].n).toBe(1);
  });

  it("deux envois simultanés du même code : un seul compte", async () => {
    await inviter("4567-89AB-CDEF");
    const r = await Promise.all([inscrire({ email: "f@invitation.test", code: "4567-89AB-CDEF" }), inscrire({ email: "g@invitation.test", code: "4567-89AB-CDEF" })]);
    expect(r.map((x) => x.statut).sort()).toEqual([201, 403]);
    expect((await comptes("f@invitation.test")) + (await comptes("g@invitation.test"))).toBe(1);
  });

  it("supprimer le compte emporte son invitation", async () => {
    await inviter("5678-9ABC-DEFG");
    expect((await inscrire({ email: "h@invitation.test", code: "5678-9ABC-DEFG" })).statut).toBe(201);
    await q("DELETE FROM utilisateurs WHERE email = 'h@invitation.test'");
    expect((await q("SELECT 1 FROM invitations WHERE note = 'essai'")).length).toBe(0);
  });
});
