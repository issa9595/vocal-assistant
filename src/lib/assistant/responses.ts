/**
 * @file responses.ts
 * @description Messages de l'assistant générés côté serveur : confirmation par
 *              défaut d'une action et erreurs gérées de l'API Gemini.
 */

import type { AssistantAction, AssistantErrorCode, AssistantResponse } from "@/types/assistant";

/**
 * Message de confirmation utilisé quand Gemini appelle une fonction sans texte.
 */
export function defaultMessageForAction(action: AssistantAction): string {
  switch (action.type) {
    case "add_event":
      return `Parfait ! J'ai ajouté "${action.event.title}" à ${action.event.start}.`;
    case "update_event":
      return `J'ai mis à jour l'évènement "${action.title ?? action.eventId ?? ""}".`;
    case "delete_event":
      return `J'ai supprimé l'évènement "${action.title ?? action.eventId ?? ""}".`;
    case "list_events":
      return "Voici vos évènements.";
    case "create_plan": {
      const eventCount = action.plan.events.length;
      return `J'ai créé un plan avec ${eventCount} événement${eventCount > 1 ? "s" : ""} planifié${eventCount > 1 ? "s" : ""} dans les créneaux libres.`;
    }
    default:
      return "C'est noté !";
  }
}

const ERROR_RESPONSES: Record<AssistantErrorCode, { status: number; message: string }> = {
  QUOTA_EXCEEDED: {
    status: 429,
    message:
      "⚠️ Le quota quotidien de l'API Gemini a été atteint (20 requêtes/jour en version gratuite). Veuillez réessayer demain ou passer à un plan payant. Pour plus d'informations : https://ai.google.dev/gemini-api/docs/rate-limits",
  },
  SERVICE_UNAVAILABLE: {
    status: 503,
    message: "⚠️ Le service Gemini est temporairement surchargé. Veuillez réessayer dans quelques instants.",
  },
};

/**
 * Reconnaît les erreurs Gemini que l'on sait expliquer à l'utilisateur.
 * Le SDK les remonte tantôt par un statut HTTP, tantôt seulement dans le message.
 */
export function classifyGeminiError(error: unknown): AssistantErrorCode | null {
  if (!error || typeof error !== "object") return null;

  const apiError = error as {
    status?: number;
    message?: string;
    error?: { code?: number; status?: string };
  };
  const message = typeof apiError.message === "string" ? apiError.message : "";

  if (
    apiError.status === 429 ||
    apiError.error?.code === 429 ||
    /quota|429|RESOURCE_EXHAUSTED/.test(message)
  ) {
    return "QUOTA_EXCEEDED";
  }
  if (
    apiError.status === 503 ||
    apiError.error?.code === 503 ||
    apiError.error?.status === "UNAVAILABLE" ||
    /overloaded|503|UNAVAILABLE/.test(message)
  ) {
    return "SERVICE_UNAVAILABLE";
  }
  return null;
}

/** Corps et statut HTTP de la réponse pour une erreur gérée. */
export function handledErrorResponse(code: AssistantErrorCode): {
  status: number;
  body: AssistantResponse;
} {
  const { status, message } = ERROR_RESPONSES[code];
  return { status, body: { message, action: { type: "none" }, error: code } };
}
