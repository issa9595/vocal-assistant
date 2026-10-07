import type { AssistantResponse, GeminiRequestPayload } from "@/types/assistant";

/**
 * Appelle l'API assistant avec Gemini.
 *
 * Les erreurs gérées (quota atteint, service surchargé) sont renvoyées comme
 * une réponse normale portant un champ `error` ; les autres lèvent une exception.
 */
export async function callAssistantAPI(payload: GeminiRequestPayload): Promise<AssistantResponse> {
  const response = await fetch("/api/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await response.json();

  if (!response.ok) {
    if (response.status === 429 || response.status === 503) {
      return {
        message: data.message || "Trop de requêtes ou service indisponible. Veuillez réessayer dans quelques instants.",
        action: { type: "none" },
        error: response.status === 429 ? "QUOTA_EXCEEDED" : "SERVICE_UNAVAILABLE",
      };
    }

    throw new Error(data.message || data.error || `Erreur API: ${response.status}`);
  }

  return data;
}
