/**
 * @file authBypass.test.ts
 * @description Accès sans compte (dev) : les routes servent une identité de
 * façade et des données en mémoire, sans jamais toucher à Supabase.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimiter } from "@/lib/rate-limit";

const createClient = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/server", () => ({
  isSupabaseConfigured: () => true,
  createClient,
}));

const { GET, POST } = await import("@/app/api/events/route");
const { PUT, DELETE } = await import("@/app/api/events/[id]/route");
const current = await import("@/app/api/conversations/current/route");
const { resetMemorySupabase } = await import("@/lib/dev/memorySupabase");

const ctx = (id = "") => ({ params: Promise.resolve({ id }) });
const req = (method: string, body?: unknown) =>
  new Request("http://localhost/api/events", {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

const event = (title: string, start: string) => ({
  title,
  start,
  end: new Date(new Date(start).getTime() + 3_600_000).toISOString(),
});

beforeEach(() => {
  resetRateLimiter();
  resetMemorySupabase();
  createClient.mockReset();
  createClient.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: null }, error: null }) },
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("avec AUTH_BYPASS=true en développement", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("AUTH_BYPASS", "true");
  });

  it("permet de créer, lire, modifier et supprimer sans session", async () => {
    const created = await (
      await POST(
        req("POST", {
          events: [event("Courses", "2026-10-08T10:00:00.000Z"), event("Dentiste", "2026-10-07T08:00:00.000Z")],
        }),
        ctx()
      )
    ).json();
    expect(created.events).toHaveLength(2);

    const listed = await (await GET(req("GET"), ctx())).json();
    expect(listed.events.map((e: { title: string }) => e.title)).toEqual(["Dentiste", "Courses"]);

    const id = created.events[0].id;
    const updated = await PUT(req("PUT", { title: "Courses bio" }), ctx(id));
    expect((await updated.json()).event.title).toBe("Courses bio");

    expect((await PUT(req("PUT", { title: "x" }), ctx("evt_inconnu"))).status).toBe(404);

    await DELETE(req("DELETE"), ctx(id));
    const remaining = await (await GET(req("GET"), ctx())).json();
    expect(remaining.events.map((e: { title: string }) => e.title)).toEqual(["Dentiste"]);
  });

  it("crée puis retrouve la conversation courante", async () => {
    const first = await (await current.GET(req("GET"), ctx())).json();
    const second = await (await current.GET(req("GET"), ctx())).json();

    expect(first.conversation.id).toBeTruthy();
    expect(second.conversation.id).toBe(first.conversation.id);
    expect(first.messages).toEqual([]);
  });

  it("ne contacte jamais Supabase", async () => {
    await GET(req("GET"), ctx());
    expect(createClient).not.toHaveBeenCalled();
  });
});

describe("en production", () => {
  it("ignore AUTH_BYPASS : sans session, la route répond 401", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_BYPASS", "true");

    const response = await GET(req("GET"), ctx());

    expect(response.status).toBe(401);
    expect(createClient).toHaveBeenCalled();
  });
});
