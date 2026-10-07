/**
 * @file fallback.ts
 * @description Réponses de secours quand Gemini n'est pas configuré.
 */

import type { AssistantResponse } from "@/types/assistant";

/**
 * Génère une réponse de secours en cas d'erreur ou si l'API n'est pas configurée
 */
export function getFallbackResponse(userMessage: string): AssistantResponse {
  const lowerMessage = userMessage.toLowerCase();

  if (lowerMessage.includes("ajoute") || lowerMessage.includes("crée") || lowerMessage.includes("programme")) {
    const timeMatch = lowerMessage.match(/(\d{1,2})[h:](\d{2})?/);
    const now = new Date();
    if (timeMatch) {
      now.setHours(Number(timeMatch[1]), Number(timeMatch[2] || 0), 0, 0);
    } else {
      now.setHours(9, 0, 0, 0);
    }
    const startIso = now.toISOString();
    const endIso = new Date(now.getTime() + 60 * 60 * 1000).toISOString();

    const title = lowerMessage.replace(/(ajoute|crée|programme)/i, "").trim() || "Nouvel évènement";

    return {
      message: `J'ai ajouté "${title}" dans le calendrier.`,
      action: {
        type: "add_event",
        event: { title, start: startIso, end: endIso },
      },
    };
  }

  if (lowerMessage.includes("supprime")) {
    return {
      message: "Quel évènement dois-je supprimer ?",
      action: { type: "none" },
    };
  }

  if (lowerMessage.includes("agenda") || lowerMessage.includes("calendrier") || lowerMessage.includes("planning")) {
    return {
      message: "Voici vos évènements.",
      action: { type: "list_events" },
    };
  }

  return {
    message: "Je suis votre assistant calendrier. Vous pouvez me demander d'ajouter, modifier ou lister des évènements avec date et heure.",
    action: { type: "none" },
  };
}
