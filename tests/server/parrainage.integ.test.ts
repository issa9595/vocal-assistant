/** Parrainage : 3 invitations par membre, montrées une fois, utilisables à l'inscription. Vraie base. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const courant = { u: null as null | { id: string; email: string; prenom: string; ia_lue: boolean; accueil_fait: boolean; accord_sante: boolean | null } };
vi.mock("@/lib/rate-limit", async (orig) => ({ ...(await orig<object>()), checkRateLimit: () => ({ allowed: true, remaining: 99, retryAfterSeconds: 0 }) }));
vi.mock("@/server/auth", async (orig) => ({ ...(await orig<object>()), utilisateurCourant: async () => courant.u, ouvrirSession: async () => {} }));

const actif = process.env.LUMIA_TEST_DB === "1" && !!process.env.DATABASE_URL;

describe.skipIf(!actif)("parrainage", async () => {
  const { q } = await import("@/server/db");
  const route = await import("@/app/api/parrainage/route");
  const inscription = await import("@/app/api/auth/inscription/route");
  const req = (m: string, corps?: unknown) => new NextRequest("https://lumia.test/api/parrainage", { method: m, headers: { origin: "https://lumia.test", "x-forwarded-host": "lumia.test", "content-type": "application/json" }, body: corps ? JSON.stringify(corps) : undefined });
  const ctx = { params: Promise.resolve({}) };
  const creer = async (note = "") => { const r = await route.POST(req("POST", { note }), ctx); return { statut: r.status, corps: (await r.json()) as { code?: string; lien?: string; erreur?: string } }; };
  const etat = async () => (await (await route.GET(req("GET"), ctx)).json()) as { restantes: number; invitations: { note: string | null; utilise_le: string | null }[] };
  const membre = async () => (await q<{ id: string }>("INSERT INTO utilisateurs (email, prenom, mdp_hash) VALUES ($1,'Parrain','x') RETURNING id", [`parrain-${Date.now()}-${Math.random()}@essai.test`]))[0].id;
  let u = "";
  beforeEach(async () => { u = await membre(); courant.u = { id: u, email: "x", prenom: "Parrain", ia_lue: true, accueil_fait: true, accord_sante: null }; });

  it("3 invitations au plus, la 4e est refusée, et le lien est donné une seule fois", async () => {
    for (let i = 0; i < 3; i++) { const r = await creer(`Ami ${i}`); expect(r.statut).toBe(201); expect(r.corps.lien).toMatch(/\/inscription\?code=[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/); }
    expect((await creer()).statut).toBe(409);
    const e = await etat();
    expect(e.restantes).toBe(0);
    expect(JSON.stringify(e)).not.toMatch(/code/i);
  });

  it("des clics simultanés ne dépassent pas la limite", async () => {
    const r = await Promise.all(Array.from({ length: 6 }, () => creer()));
    expect(r.filter((x) => x.statut === 201).length).toBe(3);
  });

  it("une invitation expirée rend sa place", async () => {
    await creer("Vieux"); await creer(); await creer();
    await q("UPDATE invitations SET expire = now() - interval '1 minute' WHERE invite_par = $1 AND note = 'Vieux'", [u]);
    expect((await etat()).restantes).toBe(1);
    expect((await creer()).statut).toBe(201);
  });

  it("le lien sert à s'inscrire ; le parrain voit l'invitation utilisée ; supprimer le parrain garde le filleul", async () => {
    const { corps } = await creer("Léa");
    const email = `filleul-${Date.now()}@essai.test`;
    const r = await inscription.POST(new NextRequest("https://lumia.test/api/auth/inscription", { method: "POST", headers: { origin: "https://lumia.test", "x-forwarded-host": "lumia.test", "content-type": "application/json" }, body: JSON.stringify({ prenom: "Léa", email, mdp: "motdepasse-assez-long", accord: true, code: corps.code }) }));
    expect(r.status).toBe(201);
    const e = await etat();
    expect(e.invitations[0].note).toBe("Léa");
    expect(e.invitations[0].utilise_le).not.toBeNull();
    await q("DELETE FROM utilisateurs WHERE id = $1", [u]);
    expect((await q("SELECT 1 FROM utilisateurs WHERE email = $1", [email])).length).toBe(1);
    const [inv] = await q<{ invite_par: string | null }>("SELECT invite_par FROM invitations WHERE note = 'Léa' AND utilise_le IS NOT NULL ORDER BY cree DESC LIMIT 1");
    expect(inv.invite_par).toBeNull();
  });
});
