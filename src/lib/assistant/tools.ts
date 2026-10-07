/**
 * @file tools.ts
 * @description Fonctions exposées à Gemini (function calling) et conversion
 *              de ses appels en actions de l'application.
 */

import type { FunctionDeclaration } from "@google/genai";
import type { AssistantAction } from "@/types/assistant";

/**
 * Définition des fonctions disponibles pour Gemini (function calling)
 * Utilise parametersJsonSchema avec des types JSON Schema standards
 */
export const functionDeclarations: FunctionDeclaration[] = [
  {
    name: "add_event",
    description: "Ajoute un évènement au calendrier (jour/semaine/mois).",
    parametersJsonSchema: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Nom de l'évènement (ex: Rendez-vous client)",
        },
        start: {
          type: "string",
          description: "Date/heure de début (ISO ou texte ex: '2025-02-10T14:00' ou 'demain 14h')",
        },
        end: {
          type: "string",
          description: "Date/heure de fin (ISO). Si absent, +1h par défaut.",
        },
        description: {
          type: "string",
          description: "Description optionnelle",
        },
        location: {
          type: "string",
          description: "Lieu optionnel",
        },
      },
      required: ["title", "start"],
    },
  },
  {
    name: "update_event",
    description: "Met à jour un évènement existant (titre, horaire, description, lieu).",
    parametersJsonSchema: {
      type: "object",
      properties: {
        eventId: {
          type: "string",
          description: "Identifiant de l'évènement à modifier, tel qu'affiché entre crochets [id: ...] dans la liste des évènements existants.",
        },
        title: {
          type: "string",
          description: "Nouveau titre ou titre cible pour la recherche.",
        },
        start: {
          type: "string",
          description: "Nouvelle date/heure de début (ISO ou texte).",
        },
        end: {
          type: "string",
          description: "Nouvelle date/heure de fin (ISO).",
        },
        description: {
          type: "string",
          description: "Nouvelle description.",
        },
        location: {
          type: "string",
          description: "Nouveau lieu.",
        },
      },
      required: ["title"],
    },
  },
  {
    name: "delete_event",
    description: "Supprime un évènement du calendrier.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        eventId: {
          type: "string",
          description: "Identifiant de l'évènement à supprimer, tel qu'affiché entre crochets [id: ...] dans la liste des évènements existants.",
        },
        title: {
          type: "string",
          description: "Titre ou partie du titre de l'évènement à supprimer.",
        },
      },
      required: ["title"],
    },
  },
  {
    name: "list_events",
    description: "Liste les évènements du jour / de la semaine / du mois.",
    parametersJsonSchema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "create_plan",
    description: "Crée un plan structuré avec plusieurs événements de calendrier planifiés dans les créneaux libres. Utilise cette fonction quand l'utilisateur décrit une situation complexe nécessitant plusieurs étapes (ex: 'J'ai un dîner ce soir à 19h, je dois faire les courses, préparer le repas, etc.'). L'IA doit analyser la demande, identifier toutes les étapes nécessaires, estimer leurs durées, et créer des événements dans les créneaux libres du calendrier avant l'échéance. TOUS les items doivent être des événements avec date/heure de début et de fin. Utilise le champ groupId pour relier les événements d'un même plan.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        groupId: {
          type: "string",
          description: "Identifiant de groupe pour relier les événements d'un même plan (optionnel, généré automatiquement si absent)",
        },
        events: {
          type: "array",
          description: "Liste des événements à créer. Chaque événement DOIT avoir une date/heure de début et de fin. Les événements doivent être planifiés dans les créneaux libres avant l'échéance finale.",
          items: {
            type: "object",
            properties: {
              title: {
                type: "string",
                description: "Titre de l'événement (ex: 'Faire les courses', 'Préparer les lasagnes', 'Dîner lasagnes')",
              },
              start: {
                type: "string",
                description: "Date/heure de début au format ISO (REQUIS). Ex: '2025-12-10T15:00:00'. Doit être dans un créneau libre du calendrier.",
              },
              end: {
                type: "string",
                description: "Date/heure de fin au format ISO (REQUIS). Ex: '2025-12-10T16:00:00'. Doit être après start.",
              },
              description: {
                type: "string",
                description: "Description optionnelle de l'événement",
              },
              location: {
                type: "string",
                description: "Lieu optionnel de l'événement",
              },
            },
            required: ["title", "start", "end"],
          },
        },
      },
      required: ["events"],
    },
  },
];

/**
 * Extrait l'action depuis la réponse de Gemini
 */
export function extractAction(functionCall: { name: string; args: Record<string, unknown> } | null): AssistantAction {
  if (!functionCall) {
    return { type: "none" };
  }

  const { name, args } = functionCall;

  switch (name) {
    case "add_event":
      return {
        type: "add_event",
        event: {
          title: args.title as string,
          start: args.start as string,
          end: args.end as string | undefined,
          description: args.description as string | undefined,
          location: args.location as string | undefined,
        },
      };

    case "update_event":
      return {
        type: "update_event",
        eventId: args.eventId as string | undefined,
        title: args.title as string | undefined,
        start: args.start as string | undefined,
        end: args.end as string | undefined,
        description: args.description as string | undefined,
        location: args.location as string | undefined,
      };

    case "delete_event":
      return {
        type: "delete_event",
        eventId: args.eventId as string | undefined,
        title: args.title as string | undefined,
      };

    case "list_events":
      return {
        type: "list_events",
      };

    case "create_plan":
      return {
        type: "create_plan",
        plan: {
          groupId: (args.groupId as string | undefined) || undefined,
          events: (args.events as Array<{
            title: string;
            start: string;
            end: string;
            description?: string;
            location?: string;
          }>) || [],
        },
      };

    default:
      return { type: "none" };
  }
}
