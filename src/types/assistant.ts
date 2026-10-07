/**
 * @file assistant.ts
 * @description Types des échanges avec l'assistant IA (actions, réponse, payload).
 */

import type { CalendarViewMode } from "./calendar";
import type { MessageRole } from "./chat";

/**
 * Types d'actions que l'assistant IA peut déclencher
 * Ces actions sont utilisées via le function calling de Gemini
 */
export type AssistantActionType = 
  | "add_event"      // Ajouter un évènement
  | "update_event"   // Mettre à jour un évènement
  | "delete_event"   // Supprimer un évènement
  | "list_events"    // Lister les évènements
  | "create_plan"    // Créer un plan avec plusieurs événements dans les créneaux libres
  | "none";         // Pas d'action, juste une réponse conversationnelle

/**
 * Structure d'une action d'ajout d'évènement
 */
export interface AddEventAction {
  type: "add_event";
  event: {
    title: string;
    start: string; // ISO string
    end?: string;  // ISO string
    description?: string;
    location?: string;
  };
}

/**
 * Structure d'une action de mise à jour d'évènement
 */
export interface UpdateEventAction {
  type: "update_event";
  eventId?: string;
  title?: string;
  start?: string;
  end?: string;
  description?: string;
  location?: string;
}

/**
 * Structure d'une action de suppression d'évènement
 */
export interface DeleteEventAction {
  type: "delete_event";
  eventId?: string;
  title?: string;
}

/**
 * Structure d'une action de listage des évènements
 */
export interface ListEventsAction {
  type: "list_events";
}

/**
 * Structure d'une action de création de plan
 * 
 * Permet à l'IA de créer plusieurs événements de calendrier en une seule fois
 * pour décomposer une demande complexe. Les événements sont planifiés dans
 * les créneaux libres du calendrier avant l'échéance.
 */
export interface CreatePlanAction {
  type: "create_plan";
  plan: {
    groupId?: string; // Identifiant de groupe pour relier les événements
    events: Array<{
      title: string;
      start: string; // ISO string - date/heure de début
      end: string;   // ISO string - date/heure de fin
      description?: string;
      location?: string;
    }>;
  };
}

/**
 * Structure pour aucune action (réponse conversationnelle)
 */
export interface NoAction {
  type: "none";
}

/**
 * Union type pour toutes les actions possibles
 */
export type AssistantAction = 
  | AddEventAction 
  | UpdateEventAction 
  | DeleteEventAction 
  | ListEventsAction 
  | CreatePlanAction
  | NoAction;

/** Erreurs gérées renvoyées par /api/assistant */
export type AssistantErrorCode = "QUOTA_EXCEEDED" | "SERVICE_UNAVAILABLE";

/**
 * Réponse complète de l'assistant IA
 * Contient le message à afficher et l'action éventuelle à exécuter
 */
export interface AssistantResponse {
  message: string;
  action: AssistantAction;
  /** Présent quand la réponse est une erreur gérée (quota, service indisponible) */
  error?: AssistantErrorCode;
}

/**
 * Payload envoyé à l'API Gemini
 */
export interface GeminiRequestPayload {
  userMessage: string;
  conversationHistory: Array<{
    role: MessageRole;
    content: string;
  }>;
  currentEvents: Array<{
    id: string;
    title: string;
    start: string;
    end: string;
  }>;
  viewMode: CalendarViewMode;
  referenceDate: string; // ISO string
}

