/**
 * @file payload.ts
 * @description Validation du payload reçu par /api/assistant.
 */

import type { GeminiRequestPayload } from "@/types/assistant";
import { isValidIsoDate } from "@/lib/dateHelpers";

/** Bornes de validation du payload (anti-abus : taille, nombre d'items). */
export const LIMITS = {
  userMessage: 4_000,
  historyItems: 20,
  historyContent: 4_000,
  events: 200,
  eventField: 300,
} as const;

const VIEW_MODES = ["day", "week", "month"] as const;

/**
 * Validation stricte du payload de /api/assistant, sans dépendance externe.
 * Tout ce qui est interpolé dans le prompt système est typé et borné.
 */
export function parseAssistantPayload(
  raw: unknown
): { ok: true; payload: GeminiRequestPayload } | { ok: false; error: string } {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, error: "Body JSON invalide" };
  }
  const b = raw as Record<string, unknown>;

  if (typeof b.userMessage !== "string" || !b.userMessage.trim()) {
    return { ok: false, error: "Message utilisateur requis" };
  }
  if (b.userMessage.length > LIMITS.userMessage) {
    return { ok: false, error: `Message trop long (max ${LIMITS.userMessage} caractères)` };
  }

  if (!Array.isArray(b.conversationHistory)) {
    return { ok: false, error: "conversationHistory doit être un tableau" };
  }
  // On ne garde que les N derniers messages : borne le coût Gemini
  // et la surface d'injection de prompt.
  const history = b.conversationHistory.slice(-LIMITS.historyItems);
  for (const msg of history) {
    const m = msg as Record<string, unknown>;
    if (
      (m.role !== "user" && m.role !== "assistant") ||
      typeof m.content !== "string" ||
      m.content.length > LIMITS.historyContent
    ) {
      return { ok: false, error: "conversationHistory contient un message invalide" };
    }
  }

  if (!Array.isArray(b.currentEvents) || b.currentEvents.length > LIMITS.events) {
    return { ok: false, error: `currentEvents invalide (max ${LIMITS.events} évènements)` };
  }
  for (const ev of b.currentEvents) {
    const e = ev as Record<string, unknown>;
    if (
      typeof e.id !== "string" ||
      typeof e.title !== "string" ||
      e.id.length > LIMITS.eventField ||
      e.title.length > LIMITS.eventField ||
      !isValidIsoDate(e.start) ||
      !isValidIsoDate(e.end)
    ) {
      return { ok: false, error: "currentEvents contient un évènement invalide" };
    }
  }

  if (!VIEW_MODES.includes(b.viewMode as (typeof VIEW_MODES)[number])) {
    return { ok: false, error: "viewMode invalide" };
  }
  if (!isValidIsoDate(b.referenceDate)) {
    return { ok: false, error: "referenceDate invalide" };
  }

  return {
    ok: true,
    payload: {
      userMessage: b.userMessage,
      conversationHistory: history as GeminiRequestPayload["conversationHistory"],
      currentEvents: b.currentEvents as GeminiRequestPayload["currentEvents"],
      viewMode: b.viewMode as GeminiRequestPayload["viewMode"],
      referenceDate: b.referenceDate as string,
    },
  };
}
