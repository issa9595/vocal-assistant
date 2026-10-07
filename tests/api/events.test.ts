/**
 * @file events.test.ts
 * @description Tests des routes /api/events et /api/events/[id].
 *
 * Seul le client Supabase est simulé ; le rate limiter est le vrai module.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { resetRateLimiter } from "@/lib/rate-limit";

const state = vi.hoisted(() => ({
  user: null as { id: string } | null,
  configured: true,
  result: { data: [] as unknown, error: null as { message: string } | null },
  calls: [] as import("../helpers/supabaseMock").QueryCall[],
}));

vi.mock("@/lib/supabase/server", async () => {
  const { createSupabaseMock } = await import("../helpers/supabaseMock");
  return createSupabaseMock(state);
});

const { GET, POST } = await import("@/app/api/events/route");
const { PUT, DELETE } = await import("@/app/api/events/[id]/route");
const { resetSupabaseMockState } = await import("../helpers/supabaseMock");

const USER_ID = "11111111-1111-4111-8111-111111111111";

const row = {
  id: "evt_1",
  user_id: USER_ID,
  title: "Dentiste",
  start_time: "2026-10-07T08:00:00.000Z",
  end_time: "2026-10-07T09:00:00.000Z",
  description: null,
  location: null,
  source: "ai",
  meta: null,
  created_at: "2026-10-01T00:00:00.000Z",
};

const jsonRequest = (method: string, body: unknown, url = "http://localhost/api/events") =>
  new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const withId = (id: string) => ({ params: Promise.resolve({ id }) });

const validEvent = {
  title: "Dentiste",
  start: "2026-10-07T08:00:00.000Z",
  end: "2026-10-07T09:00:00.000Z",
};

beforeEach(() => {
  resetRateLimiter();
  resetSupabaseMockState(state);
});

describe("GET /api/events", () => {
  it("renvoie les évènements de l'utilisateur au format de l'app", async () => {
    state.result = { data: [row], error: null };

    const response = await GET(new Request("http://localhost/api/events"), withId(""));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.events).toEqual([
      {
        id: "evt_1",
        title: "Dentiste",
        start: row.start_time,
        end: row.end_time,
        createdAt: row.created_at,
        source: "ai",
      },
    ]);
    expect(state.calls[0].filters).toContainEqual(["eq", "user_id", USER_ID]);
  });

  it("applique les bornes start / end de la query string", async () => {
    await GET(
      new Request("http://localhost/api/events?start=2026-10-01&end=2026-10-31"),
      withId("")
    );

    expect(state.calls[0].filters).toContainEqual(["gte", "start_time", "2026-10-01"]);
    expect(state.calls[0].filters).toContainEqual(["lte", "start_time", "2026-10-31"]);
  });

  it("renvoie 401 sans session", async () => {
    state.user = null;
    const response = await GET(new Request("http://localhost/api/events"), withId(""));
    expect(response.status).toBe(401);
    expect(state.calls).toEqual([]);
  });

  it("renvoie 503 quand Supabase n'est pas configuré", async () => {
    state.configured = false;
    const response = await GET(new Request("http://localhost/api/events"), withId(""));
    expect(response.status).toBe(503);
  });

  it("renvoie 500 sans détail Postgres si la requête échoue", async () => {
    state.result = { data: null, error: { message: "relation does not exist" } };
    const response = await GET(new Request("http://localhost/api/events"), withId(""));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("relation");
  });
});

describe("POST /api/events", () => {
  it("insère les évènements pour l'utilisateur connecté et les renvoie", async () => {
    state.result = { data: [row], error: null };

    const response = await POST(jsonRequest("POST", { events: [validEvent] }), withId(""));

    expect(response.status).toBe(200);
    expect((await response.json()).events[0].id).toBe("evt_1");

    const inserted = state.calls[0].payload as Array<Record<string, unknown>>;
    expect(state.calls[0].op).toBe("insert");
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({
      user_id: USER_ID,
      title: "Dentiste",
      start_time: validEvent.start,
      end_time: validEvent.end,
      source: "manual",
    });
    expect(inserted[0].id).toMatch(/^evt_/);
  });

  it("ignore un user_id ou un id fournis par le client", async () => {
    state.result = { data: [row], error: null };

    await POST(
      jsonRequest("POST", { events: [{ ...validEvent, id: "evt_pirate", user_id: "autre" }] }),
      withId("")
    );

    const inserted = state.calls[0].payload as Array<Record<string, unknown>>;
    expect(inserted[0].user_id).toBe(USER_ID);
    expect(inserted[0].id).not.toBe("evt_pirate");
  });

  it.each([
    ["titre manquant", { events: [{ ...validEvent, title: "" }] }],
    ["titre trop long", { events: [{ ...validEvent, title: "x".repeat(301) }] }],
    ["liste vide", { events: [] }],
    ["date invalide", { events: [{ ...validEvent, start: "demain 14h" }] }],
    ["date de fin manquante", { events: [{ title: "Dentiste", start: validEvent.start }] }],
    ["body non JSON", "pas du json"],
    ["trop d'évènements", { events: Array.from({ length: 51 }, () => validEvent) }],
  ])("renvoie 400 : %s", async (_label, body) => {
    const response = await POST(jsonRequest("POST", body), withId(""));
    expect(response.status).toBe(400);
    expect(state.calls).toEqual([]);
  });

  it("renvoie 401 sans session", async () => {
    state.user = null;
    const response = await POST(jsonRequest("POST", { events: [validEvent] }), withId(""));
    expect(response.status).toBe(401);
  });

  it("renvoie 429 au-delà de 60 écritures par minute", async () => {
    state.result = { data: [row], error: null };
    for (let i = 0; i < 60; i++) {
      await POST(jsonRequest("POST", { events: [validEvent] }), withId(""));
    }
    const response = await POST(jsonRequest("POST", { events: [validEvent] }), withId(""));
    expect(response.status).toBe(429);
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});

describe("PUT /api/events/[id]", () => {
  it("met à jour l'évènement de l'utilisateur et le renvoie", async () => {
    state.result = { data: { ...row, title: "Dentiste (reporté)" }, error: null };

    const response = await PUT(
      jsonRequest("PUT", { title: "Dentiste (reporté)", start: "2026-10-08T08:00:00.000Z" }),
      withId("evt_1")
    );

    expect(response.status).toBe(200);
    expect((await response.json()).event.title).toBe("Dentiste (reporté)");
    expect(state.calls[0].op).toBe("update");
    expect(state.calls[0].payload).toEqual({
      title: "Dentiste (reporté)",
      start_time: "2026-10-08T08:00:00.000Z",
    });
    expect(state.calls[0].filters).toEqual([
      ["eq", "id", "evt_1"],
      ["eq", "user_id", USER_ID],
    ]);
  });

  it("renvoie 401 sans session", async () => {
    state.user = null;
    const response = await PUT(jsonRequest("PUT", { title: "x" }), withId("evt_1"));
    expect(response.status).toBe(401);
  });

  it("renvoie 404 quand l'évènement n'existe pas pour cet utilisateur", async () => {
    state.result = { data: null, error: null };
    const response = await PUT(jsonRequest("PUT", { title: "x" }), withId("evt_inconnu"));
    expect(response.status).toBe(404);
  });

  it.each([
    ["titre vide", { title: "" }],
    ["titre trop long", { title: "x".repeat(301) }],
    ["date invalide", { start: "demain 14h" }],
    ["description trop longue", { description: "x".repeat(2001) }],
    ["source inconnue", { source: "pirate" }],
    ["aucun champ connu", { user_id: "autre" }],
  ])("renvoie 400 sans écrire en base : %s", async (_label, body) => {
    const response = await PUT(jsonRequest("PUT", body), withId("evt_1"));
    expect(response.status).toBe(400);
    expect(state.calls).toEqual([]);
  });

  it("ne laisse pas modifier le propriétaire de l'évènement", async () => {
    state.result = { data: row, error: null };
    await PUT(jsonRequest("PUT", { title: "ok", user_id: "autre", id: "evt_9" }), withId("evt_1"));
    expect(state.calls[0].payload).toEqual({ title: "ok" });
  });

  it("partage le quota d'écritures avec la création", async () => {
    state.result = { data: row, error: null };
    for (let i = 0; i < 60; i++) {
      await PUT(jsonRequest("PUT", { title: "ok" }), withId("evt_1"));
    }
    const response = await PUT(jsonRequest("PUT", { title: "ok" }), withId("evt_1"));
    expect(response.status).toBe(429);
  });
});

describe("DELETE /api/events/[id]", () => {
  it("supprime uniquement l'évènement de l'utilisateur connecté", async () => {
    const response = await DELETE(new Request("http://localhost/api/events/evt_1", { method: "DELETE" }), withId("evt_1"));

    expect(response.status).toBe(200);
    expect(state.calls[0].op).toBe("delete");
    expect(state.calls[0].filters).toEqual([
      ["eq", "id", "evt_1"],
      ["eq", "user_id", USER_ID],
    ]);
  });

  it("renvoie 401 sans session", async () => {
    state.user = null;
    const response = await DELETE(new Request("http://localhost/api/events/evt_1", { method: "DELETE" }), withId("evt_1"));
    expect(response.status).toBe(401);
  });
});
