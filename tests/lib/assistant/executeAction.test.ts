import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  executeAssistantAction,
  findEventByTitle,
  type ActionDeps,
} from "@/lib/assistant/executeAction";
import type { CalendarEvent } from "@/types/calendar";

const event = (id: string, title: string, start: string, hours = 1): CalendarEvent => ({
  id,
  title,
  start: new Date(start),
  end: new Date(new Date(start).getTime() + hours * 3_600_000),
  createdAt: new Date("2026-10-01T00:00:00Z"),
  description: "Salle B",
});

const events = [
  event("evt_1", "Réunion produit", "2026-10-07T08:00:00Z", 2),
  event("evt_2", "Dentiste", "2026-10-08T14:00:00Z"),
];

const deps = {
  events,
  createEvents: vi.fn<ActionDeps["createEvents"]>(async () => []),
  updateEvent: vi.fn<ActionDeps["updateEvent"]>(async () => undefined),
  deleteEvent: vi.fn<ActionDeps["deleteEvent"]>(async () => undefined),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("add_event", () => {
  it("crée l'évènement avec la source « ai » et +1h par défaut", async () => {
    const result = await executeAssistantAction(
      { type: "add_event", event: { title: "Sport", start: "2026-10-09T18:00:00+02:00" } },
      deps
    );

    expect(result).toEqual({ ok: true });
    expect(deps.createEvents).toHaveBeenCalledTimes(1);
    const [created] = deps.createEvents.mock.calls[0][0];
    expect(created).toMatchObject({ title: "Sport", source: "ai" });
    expect(created.end.getTime() - created.start.getTime()).toBe(3_600_000);
  });

  it("signale une date incompréhensible sans rien créer", async () => {
    const result = await executeAssistantAction(
      { type: "add_event", event: { title: "Sport", start: "demain 18h" } },
      deps
    );

    expect(result.ok).toBe(false);
    expect(deps.createEvents).not.toHaveBeenCalled();
  });

  it("signale l'échec si l'enregistrement échoue", async () => {
    deps.createEvents.mockRejectedValueOnce(new Error("Erreur serveur"));

    const result = await executeAssistantAction(
      { type: "add_event", event: { title: "Sport", start: "2026-10-09T18:00:00Z" } },
      deps
    );

    expect(result.ok).toBe(false);
  });
});

describe("create_plan", () => {
  it("crée tous les évènements en un seul appel, reliés par un groupId", async () => {
    await executeAssistantAction(
      {
        type: "create_plan",
        plan: {
          events: [
            { title: "Courses", start: "2026-10-09T15:00:00Z", end: "2026-10-09T16:00:00Z" },
            { title: "Cuisine", start: "2026-10-09T16:00:00Z", end: "2026-10-09T17:00:00Z" },
          ],
        },
      },
      deps
    );

    expect(deps.createEvents).toHaveBeenCalledTimes(1);
    const created = deps.createEvents.mock.calls[0][0];
    expect(created).toHaveLength(2);
    expect(created[0].meta?.groupId).toBeTruthy();
    expect(created[1].meta?.groupId).toBe(created[0].meta?.groupId);
  });
});

describe("update_event", () => {
  it("déplace l'évènement désigné par son id en conservant sa durée", async () => {
    await executeAssistantAction(
      { type: "update_event", eventId: "evt_1", start: "2026-10-10T10:00:00Z" },
      deps
    );

    const [id, updates] = deps.updateEvent.mock.calls[0];
    expect(id).toBe("evt_1");
    expect(updates.start?.toISOString()).toBe("2026-10-10T10:00:00.000Z");
    expect(updates.end?.toISOString()).toBe("2026-10-10T12:00:00.000Z");
  });

  it("retrouve l'évènement par son titre sans le renommer", async () => {
    await executeAssistantAction(
      { type: "update_event", title: "réunion produit", start: "2026-10-10T10:00:00Z" },
      deps
    );

    const [id, updates] = deps.updateEvent.mock.calls[0];
    expect(id).toBe("evt_1");
    expect(updates).not.toHaveProperty("title");
  });

  it("renomme quand l'id est fourni avec un nouveau titre", async () => {
    await executeAssistantAction(
      { type: "update_event", eventId: "evt_2", title: "Orthodontiste" },
      deps
    );

    expect(deps.updateEvent.mock.calls[0][1]).toMatchObject({ title: "Orthodontiste" });
  });

  it("n'envoie pas les champs que le modèle n'a pas fournis", async () => {
    await executeAssistantAction(
      { type: "update_event", eventId: "evt_1", location: "Paris" },
      deps
    );

    const updates = deps.updateEvent.mock.calls[0][1];
    expect(updates).toEqual({ source: "voice", location: "Paris" });
  });

  it("signale un évènement introuvable au lieu de ne rien faire en silence", async () => {
    const result = await executeAssistantAction(
      { type: "update_event", title: "inexistant", start: "2026-10-10T10:00:00Z" },
      deps
    );

    expect(result.ok).toBe(false);
    expect(deps.updateEvent).not.toHaveBeenCalled();
  });
});

describe("delete_event", () => {
  it("supprime par id, ou par titre à défaut", async () => {
    await executeAssistantAction({ type: "delete_event", eventId: "evt_2" }, deps);
    await executeAssistantAction({ type: "delete_event", title: "dentiste" }, deps);

    expect(deps.deleteEvent.mock.calls).toEqual([["evt_2"], ["evt_2"]]);
  });

  it("signale un évènement introuvable", async () => {
    const result = await executeAssistantAction({ type: "delete_event", title: "inexistant" }, deps);

    expect(result.ok).toBe(false);
    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });
});

describe("actions sans effet", () => {
  it("list_events et none réussissent sans toucher au calendrier", async () => {
    expect(await executeAssistantAction({ type: "list_events" }, deps)).toEqual({ ok: true });
    expect(await executeAssistantAction({ type: "none" }, deps)).toEqual({ ok: true });
    expect(deps.createEvents).not.toHaveBeenCalled();
  });
});

describe("findEventByTitle", () => {
  it("ignore la casse et les espaces autour", () => {
    expect(findEventByTitle(events, "  DENTISTE ")?.id).toBe("evt_2");
    expect(findEventByTitle(events, "piscine")).toBeUndefined();
  });
});
