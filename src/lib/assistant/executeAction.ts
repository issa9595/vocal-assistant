/**
 * @file executeAction.ts
 * @description Applique au calendrier l'action décidée par l'assistant.
 *
 * Isolé du composant pour être testable : la fonction reçoit les évènements
 * courants et les opérations du store, et indique si l'action a réellement
 * abouti. L'interface peut ainsi ne pas annoncer « c'est fait » à tort.
 */

import type { AssistantAction } from "@/types/assistant";
import type { CalendarEvent, CalendarEventUpdate, NewCalendarEvent } from "@/types/calendar";
import { isValidDate } from "@/lib/dateHelpers";

const ONE_HOUR_MS = 60 * 60 * 1000;

export interface ActionDeps {
  events: CalendarEvent[];
  createEvents: (events: NewCalendarEvent[]) => Promise<unknown>;
  updateEvent: (eventId: string, updates: CalendarEventUpdate) => Promise<unknown>;
  deleteEvent: (eventId: string) => Promise<unknown>;
}

export type ActionResult = { ok: true } | { ok: false; message: string };

const failure = (message: string): ActionResult => ({ ok: false, message });

const INVALID_DATE = "Je n'ai pas compris la date de l'évènement. Pouvez-vous la reformuler ?";
const NOT_FOUND = "Je n'ai pas trouvé cet évènement dans votre calendrier.";
const SAVE_FAILED = "Je n'ai pas pu enregistrer la modification dans votre calendrier. Veuillez réessayer.";

/** Premier évènement dont le titre contient le texte donné (insensible à la casse). */
export function findEventByTitle(events: CalendarEvent[], title: string): CalendarEvent | undefined {
  const normalized = title.toLowerCase().trim();
  return events.find((evt) => evt.title.toLowerCase().includes(normalized));
}

/**
 * Retrouve l'évènement visé : par son id si le modèle l'a fourni et qu'il
 * existe, sinon par son titre.
 */
function resolveTarget(
  events: CalendarEvent[],
  eventId: string | undefined,
  title: string | undefined
): { target?: CalendarEvent; matchedById: boolean } {
  const byId = eventId ? events.find((evt) => evt.id === eventId) : undefined;
  if (byId) return { target: byId, matchedById: true };
  return { target: title ? findEventByTitle(events, title) : undefined, matchedById: false };
}

export async function executeAssistantAction(
  action: AssistantAction,
  deps: ActionDeps
): Promise<ActionResult> {
  try {
    switch (action.type) {
      case "add_event": {
        const start = action.event.start ? new Date(action.event.start) : new Date();
        const end = action.event.end
          ? new Date(action.event.end)
          : new Date(start.getTime() + ONE_HOUR_MS);
        if (!isValidDate(start) || !isValidDate(end)) return failure(INVALID_DATE);

        await deps.createEvents([
          {
            title: action.event.title,
            start,
            end,
            description: action.event.description,
            location: action.event.location,
            source: "ai",
          },
        ]);
        return { ok: true };
      }

      case "create_plan": {
        // Tous les évènements du plan partagent un groupId
        const groupId =
          action.plan.groupId || `group_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        const events: NewCalendarEvent[] = action.plan.events.map((event) => ({
          title: event.title,
          start: new Date(event.start),
          end: new Date(event.end),
          description: event.description,
          location: event.location,
          source: "ai",
          meta: { groupId },
        }));
        if (events.some((evt) => !isValidDate(evt.start) || !isValidDate(evt.end))) {
          return failure(INVALID_DATE);
        }
        if (events.length === 0) return { ok: true };

        await deps.createEvents(events);
        return { ok: true };
      }

      case "update_event": {
        const { target, matchedById } = resolveTarget(deps.events, action.eventId, action.title);
        if (!target) return failure(NOT_FOUND);

        // On n'envoie que les champs réellement fournis : un champ absent ne
        // doit pas écraser la valeur existante.
        const updates: CalendarEventUpdate = { source: "voice" };
        // Le titre ne vaut « nouveau titre » que si l'évènement a été identifié
        // par son id ; sinon il a servi de clé de recherche.
        if (matchedById && action.title) updates.title = action.title;
        if (action.start) {
          const start = new Date(action.start);
          if (!isValidDate(start)) return failure(INVALID_DATE);
          updates.start = start;
          // Déplacement sans nouvelle fin : on conserve la durée d'origine
          if (!action.end) {
            updates.end = new Date(start.getTime() + (target.end.getTime() - target.start.getTime()));
          }
        }
        if (action.end) {
          const end = new Date(action.end);
          if (!isValidDate(end)) return failure(INVALID_DATE);
          updates.end = end;
        }
        if (action.description !== undefined) updates.description = action.description;
        if (action.location !== undefined) updates.location = action.location;

        await deps.updateEvent(target.id, updates);
        return { ok: true };
      }

      case "delete_event": {
        const { target } = resolveTarget(deps.events, action.eventId, action.title);
        if (!target) return failure(NOT_FOUND);

        await deps.deleteEvent(target.id);
        return { ok: true };
      }

      case "list_events":
      case "none":
      default:
        return { ok: true };
    }
  } catch (error) {
    console.error("Erreur lors de l'exécution de l'action de l'assistant:", error);
    return failure(SAVE_FAILED);
  }
}
