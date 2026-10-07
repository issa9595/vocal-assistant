/**
 * @file eventsApi.ts
 * @description Client HTTP des routes /api/events : seul point d'accès du
 *              navigateur aux évènements stockés dans Supabase.
 */

import type { CalendarEvent, CalendarEventUpdate, NewCalendarEvent } from "@/types/calendar";

/** Évènement tel que renvoyé par l'API (dates sérialisées en string JSON) */
interface EventDTO extends Omit<CalendarEvent, "start" | "end" | "createdAt"> {
  start: string;
  end: string;
  createdAt: string;
}

const fromDTO = (dto: EventDTO): CalendarEvent => ({
  ...dto,
  start: new Date(dto.start),
  end: new Date(dto.end),
  createdAt: new Date(dto.createdAt),
});

/**
 * Appelle l'API et lève une erreur si la réponse n'est pas un succès :
 * un échec serveur ne doit jamais passer pour une écriture réussie.
 */
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.error || `Erreur API évènements (${response.status})`);
  }
  return data as T;
}

export const eventsApi = {
  async list(): Promise<CalendarEvent[]> {
    const data = await request<{ events: EventDTO[] }>("/api/events");
    return data.events.map(fromDTO);
  },

  async create(events: NewCalendarEvent[]): Promise<CalendarEvent[]> {
    const data = await request<{ events: EventDTO[] }>("/api/events", {
      method: "POST",
      body: JSON.stringify({ events }),
    });
    return data.events.map(fromDTO);
  },

  async update(id: string, updates: CalendarEventUpdate): Promise<CalendarEvent> {
    const data = await request<{ event: EventDTO }>(`/api/events/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(updates),
    });
    return fromDTO(data.event);
  },

  async remove(id: string): Promise<void> {
    await request<{ success: true }>(`/api/events/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },
};
