import { describe, expect, it } from "vitest";
import { LIMITS, parseAssistantPayload } from "@/lib/assistant/payload";
import { classifyGeminiError, handledErrorResponse } from "@/lib/assistant/responses";

const valid = {
  userMessage: "Ajoute un rendez-vous demain à 14h",
  conversationHistory: [{ role: "user", content: "Bonjour" }],
  currentEvents: [
    { id: "evt_1", title: "Dentiste", start: "2026-10-07T08:00:00Z", end: "2026-10-07T09:00:00Z" },
  ],
  viewMode: "day",
  referenceDate: "2026-10-07T00:00:00Z",
};

describe("parseAssistantPayload", () => {
  it("accepte un payload valide", () => {
    const parsed = parseAssistantPayload(valid);
    expect(parsed.ok).toBe(true);
  });

  it("ne garde que les derniers messages de l'historique", () => {
    const history = Array.from({ length: LIMITS.historyItems + 5 }, (_, i) => ({
      role: "user",
      content: `message ${i}`,
    }));
    const parsed = parseAssistantPayload({ ...valid, conversationHistory: history });

    expect(parsed.ok && parsed.payload.conversationHistory).toHaveLength(LIMITS.historyItems);
    expect(parsed.ok && parsed.payload.conversationHistory[0].content).toBe("message 5");
  });

  it.each([
    ["body absent", undefined],
    ["message vide", { ...valid, userMessage: "   " }],
    ["message trop long", { ...valid, userMessage: "x".repeat(LIMITS.userMessage + 1) }],
    ["historique non tableau", { ...valid, conversationHistory: "oops" }],
    ["rôle inconnu", { ...valid, conversationHistory: [{ role: "system", content: "x" }] }],
    ["trop d'évènements", { ...valid, currentEvents: Array(LIMITS.events + 1).fill(valid.currentEvents[0]) }],
    ["date d'évènement invalide", { ...valid, currentEvents: [{ ...valid.currentEvents[0], start: "demain" }] }],
    ["vue inconnue", { ...valid, viewMode: "year" }],
    ["date de référence invalide", { ...valid, referenceDate: "nope" }],
  ])("refuse : %s", (_label, payload) => {
    expect(parseAssistantPayload(payload).ok).toBe(false);
  });
});

describe("classifyGeminiError", () => {
  it("reconnaît un quota dépassé par statut ou par message", () => {
    expect(classifyGeminiError({ status: 429 })).toBe("QUOTA_EXCEEDED");
    expect(classifyGeminiError(new Error("RESOURCE_EXHAUSTED: quota"))).toBe("QUOTA_EXCEEDED");
  });

  it("reconnaît un service surchargé", () => {
    expect(classifyGeminiError({ status: 503 })).toBe("SERVICE_UNAVAILABLE");
    expect(classifyGeminiError(new Error("The model is overloaded"))).toBe("SERVICE_UNAVAILABLE");
  });

  it("laisse passer les autres erreurs", () => {
    expect(classifyGeminiError(new Error("boom"))).toBeNull();
    expect(classifyGeminiError(null)).toBeNull();
  });

  it("produit une réponse sans action portant le code d'erreur", () => {
    const { status, body } = handledErrorResponse("QUOTA_EXCEEDED");
    expect(status).toBe(429);
    expect(body.action).toEqual({ type: "none" });
    expect(body.error).toBe("QUOTA_EXCEEDED");
  });
});
