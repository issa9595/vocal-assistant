import { beforeEach, describe, expect, it, vi } from "vitest";

// Le store persiste ses préférences d'affichage : on fournit un stockage en mémoire.
const memory = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
vi.stubGlobal("fetch", fetchMock);

const { useCalendarStore } = await import("@/store/useCalendarStore");
const { useChatStore } = await import("@/store/useChatStore");
const { clearLocalUserData } = await import("@/lib/clearLocalUserData");

const dto = (id: string, title: string, start: string) => ({
  id,
  title,
  start,
  end: new Date(new Date(start).getTime() + 3_600_000).toISOString(),
  createdAt: "2026-10-01T00:00:00.000Z",
});

beforeEach(() => {
  fetchMock.mockReset();
  memory.clear();
  useCalendarStore.setState({ events: [], status: "idle" });
});

describe("loadEvents", () => {
  it("remplace les évènements par ceux de Supabase, triés par date", async () => {
    fetchMock.mockResolvedValueOnce(
      json({
        events: [
          dto("evt_2", "Courses", "2026-10-08T10:00:00.000Z"),
          dto("evt_1", "Dentiste", "2026-10-07T08:00:00.000Z"),
        ],
      })
    );

    await useCalendarStore.getState().loadEvents();

    const { events, status } = useCalendarStore.getState();
    expect(status).toBe("ready");
    expect(events.map((e) => e.id)).toEqual(["evt_1", "evt_2"]);
    expect(events[0].start).toBeInstanceOf(Date);
  });

  it("passe en erreur sans inventer d'évènements si l'API échoue", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: "Erreur serveur" }, 500));

    await useCalendarStore.getState().loadEvents();

    expect(useCalendarStore.getState().status).toBe("error");
    expect(useCalendarStore.getState().events).toEqual([]);
  });
});

describe("createEvents", () => {
  const input = {
    title: "Dentiste",
    start: new Date("2026-10-07T08:00:00.000Z"),
    end: new Date("2026-10-07T09:00:00.000Z"),
  };

  it("enregistre une seule fois et garde l'identifiant du serveur", async () => {
    fetchMock.mockResolvedValueOnce(
      json({ events: [dto("evt_serveur", "Dentiste", "2026-10-07T08:00:00.000Z")] })
    );

    await useCalendarStore.getState().createEvents([input]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/events");
    expect(useCalendarStore.getState().events.map((e) => e.id)).toEqual(["evt_serveur"]);
  });

  it("rejette et n'ajoute rien localement si l'API échoue", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: "Erreur serveur" }, 500));

    await expect(useCalendarStore.getState().createEvents([input])).rejects.toThrow("Erreur serveur");
    expect(useCalendarStore.getState().events).toEqual([]);
  });
});

describe("updateEvent / deleteEvent", () => {
  beforeEach(async () => {
    fetchMock.mockResolvedValueOnce(
      json({ events: [dto("evt_1", "Dentiste", "2026-10-07T08:00:00.000Z")] })
    );
    await useCalendarStore.getState().loadEvents();
  });

  it("applique la version renvoyée par le serveur", async () => {
    fetchMock.mockResolvedValueOnce(
      json({ event: dto("evt_1", "Dentiste", "2026-10-09T08:00:00.000Z") })
    );

    await useCalendarStore.getState().updateEvent("evt_1", { start: new Date("2026-10-09T08:00:00.000Z") });

    expect(fetchMock.mock.calls[1][0]).toBe("/api/events/evt_1");
    expect(useCalendarStore.getState().events[0].start.toISOString()).toBe("2026-10-09T08:00:00.000Z");
  });

  it("laisse l'évènement intact si la mise à jour échoue", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: "Événement non trouvé" }, 404));

    await expect(
      useCalendarStore.getState().updateEvent("evt_1", { title: "Autre" })
    ).rejects.toThrow("Événement non trouvé");
    expect(useCalendarStore.getState().events[0].title).toBe("Dentiste");
  });

  it("ne retire l'évènement qu'après confirmation du serveur", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: "Erreur serveur" }, 500));
    await expect(useCalendarStore.getState().deleteEvent("evt_1")).rejects.toThrow();
    expect(useCalendarStore.getState().events).toHaveLength(1);

    fetchMock.mockResolvedValueOnce(json({ success: true }));
    await useCalendarStore.getState().deleteEvent("evt_1");
    expect(useCalendarStore.getState().events).toEqual([]);
  });
});

describe("persistance", () => {
  it("n'écrit jamais les évènements dans le navigateur", async () => {
    fetchMock.mockResolvedValueOnce(
      json({ events: [dto("evt_1", "Rendez-vous privé", "2026-10-07T08:00:00.000Z")] })
    );
    await useCalendarStore.getState().loadEvents();
    useCalendarStore.getState().setViewMode("week");

    const stored = [...memory.values()].join("");
    expect(stored).toContain("week");
    expect(stored).not.toContain("Rendez-vous privé");
  });
});

describe("clearLocalUserData", () => {
  it("vide l'agenda et le chat, et purge les anciens caches", () => {
    useCalendarStore.setState({
      events: [
        {
          id: "evt_1",
          title: "Privé",
          start: new Date(),
          end: new Date(),
          createdAt: new Date(),
        },
      ],
      status: "ready",
    });
    useChatStore.setState({
      messages: [{ id: "msg_1", role: "user", content: "Privé", createdAt: new Date() }],
      conversationId: "conv_1",
      isHydrated: true,
    });
    memory.set("voice-planner-chat", "{\"state\":{\"messages\":[\"ancien cache\"]}}");

    clearLocalUserData();

    expect(useCalendarStore.getState().events).toEqual([]);
    expect(useCalendarStore.getState().status).toBe("idle");
    expect(useChatStore.getState().messages).toEqual([]);
    expect(useChatStore.getState().conversationId).toBeNull();
    expect(useChatStore.getState().isHydrated).toBe(false);
    expect(memory.size).toBe(0);
  });
});
