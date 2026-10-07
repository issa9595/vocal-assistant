/**
 * @file account.test.ts
 * @description Tests de la route DELETE /api/account (AUTH-04, suppression RGPD).
 *
 * Le client Supabase est le seul élément simulé : il dépend de `next/headers`,
 * indisponible hors d'une vraie requête. Le rate limiter, lui, est le vrai
 * module — c'est son comportement réel qui est vérifié ici.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { resetRateLimiter } from "@/lib/rate-limit";

/** État piloté par chaque test, lu par le mock du client Supabase. */
const state = vi.hoisted(() => ({
  user: null as { id: string } | null,
  rpcError: null as { message: string } | null,
  configured: true,
  rpcCalls: [] as string[],
  signOutCalls: 0,
}));

vi.mock("@/lib/supabase/server", () => ({
  isSupabaseConfigured: () => state.configured,
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: state.user }, error: null }),
      signOut: async () => {
        state.signOutCalls += 1;
        return { error: null };
      },
    },
    rpc: async (fn: string) => {
      state.rpcCalls.push(fn);
      return { data: null, error: state.rpcError };
    },
  }),
}));

const { DELETE } = await import("@/app/api/account/route");

beforeEach(() => {
  resetRateLimiter();
  state.user = { id: "11111111-1111-4111-8111-111111111111" };
  state.rpcError = null;
  state.configured = true;
  state.rpcCalls = [];
  state.signOutCalls = 0;
});

describe("DELETE /api/account", () => {
  it("supprime le compte et renvoie 200 quand la session est valide", async () => {
    const response = await DELETE();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true });
    expect(state.rpcCalls).toEqual(["delete_my_account"]);
  });

  it("déconnecte l'utilisateur après une suppression réussie", async () => {
    await DELETE();

    expect(state.signOutCalls).toBe(1);
  });

  it("renvoie 401 et ne supprime rien sans session", async () => {
    state.user = null;

    const response = await DELETE();

    expect(response.status).toBe(401);
    expect(state.rpcCalls).toEqual([]);
  });

  it("renvoie 500 sans déconnecter si la fonction Postgres échoue", async () => {
    state.rpcError = { message: "permission denied for table users" };

    const response = await DELETE();

    expect(response.status).toBe(500);
    expect(state.signOutCalls).toBe(0);
  });

  it("ne divulgue pas le détail de l'erreur Postgres au client", async () => {
    state.rpcError = { message: "permission denied for table users" };

    const body = await (await DELETE()).json();

    expect(JSON.stringify(body)).not.toContain("permission denied");
  });

  it("renvoie 429 avec Retry-After au-delà de 3 tentatives par heure", async () => {
    await DELETE();
    await DELETE();
    await DELETE();

    const response = await DELETE();

    expect(response.status).toBe(429);
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("compte le quota par utilisateur et non globalement", async () => {
    await DELETE();
    await DELETE();
    await DELETE();

    state.user = { id: "22222222-2222-4222-8222-222222222222" };
    const response = await DELETE();

    expect(response.status).toBe(200);
  });

  it("renvoie 503 quand Supabase n'est pas configuré", async () => {
    state.configured = false;

    const response = await DELETE();

    expect(response.status).toBe(503);
    expect(state.rpcCalls).toEqual([]);
  });
});
