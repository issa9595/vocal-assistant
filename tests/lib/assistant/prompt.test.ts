import { describe, expect, it } from "vitest";
import { buildSystemPrompt, formatEventsForContext } from "@/lib/assistant/prompt";

const events = [
  {
    id: "evt_1759831200000_abc123",
    title: "Réunion produit",
    // 14h à Paris (UTC+2 en octobre)
    start: "2026-10-07T12:00:00.000Z",
    end: "2026-10-07T13:00:00.000Z",
  },
];

const context = {
  events,
  viewMode: "week" as const,
  referenceDate: "2026-10-07T00:00:00.000Z",
  now: "2026-10-07T11:30:00+02:00",
};

describe("buildSystemPrompt", () => {
  it("ne laisse aucun marqueur non remplacé", () => {
    expect(buildSystemPrompt(context)).not.toMatch(/\{[A-Z_]+\}/);
  });

  it("injecte la date actuelle partout où elle est attendue", () => {
    const occurrences = buildSystemPrompt(context).split(context.now).length - 1;
    expect(occurrences).toBe(6);
  });

  it("n'interprète pas les motifs de remplacement contenus dans un titre", () => {
    const prompt = buildSystemPrompt({
      ...context,
      events: [{ ...events[0], title: "Budget $& et $1" }],
    });
    expect(prompt).toContain("Budget $& et $1");
  });
});

describe("formatEventsForContext", () => {
  it("fournit l'identifiant et les heures en heure de Paris", () => {
    const line = formatEventsForContext(events);
    expect(line).toContain("[id: evt_1759831200000_abc123]");
    expect(line).toContain("14:00");
    expect(line).toContain("15:00");
    expect(line).toContain("Réunion produit");
  });

  it("indique un calendrier vide", () => {
    expect(formatEventsForContext([])).toBe("Aucun évènement dans le calendrier.");
  });
});
