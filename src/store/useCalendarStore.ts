/**
 * @file useCalendarStore.ts
 * @description Store Zustand du calendrier.
 *
 * Supabase est la source de vérité des évènements : ils sont chargés à
 * l'ouverture de l'app et chaque écriture passe par l'API avant de modifier
 * l'état local. Les évènements ne sont donc jamais persistés dans le
 * navigateur ; seules les préférences d'affichage (vue, date de référence)
 * le sont.
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  CalendarEvent,
  CalendarEventUpdate,
  CalendarViewMode,
  NewCalendarEvent,
} from "@/types/calendar";
import { eventsApi } from "@/services/eventsApi";

type LoadStatus = "idle" | "loading" | "ready" | "error";

interface CalendarStore {
  events: CalendarEvent[];
  /** État du chargement des évènements depuis Supabase */
  status: LoadStatus;
  viewMode: CalendarViewMode;
  referenceDate: Date;

  // Évènements (chaque méthode rejette si l'API échoue)
  loadEvents: () => Promise<void>;
  createEvents: (events: NewCalendarEvent[]) => Promise<CalendarEvent[]>;
  updateEvent: (eventId: string, updates: CalendarEventUpdate) => Promise<CalendarEvent>;
  deleteEvent: (eventId: string) => Promise<void>;
  /** Oublie les évènements en mémoire (déconnexion) */
  reset: () => void;

  // Vue
  setViewMode: (mode: CalendarViewMode) => void;
  setReferenceDate: (date: Date) => void;
  goToToday: () => void;
}

const VIEW_MODES: readonly CalendarViewMode[] = ["day", "week", "month"];

const byStart = (a: CalendarEvent, b: CalendarEvent) => a.start.getTime() - b.start.getTime();

export const useCalendarStore = create<CalendarStore>()(
  persist(
    (set, get) => ({
      events: [],
      status: "idle",
      viewMode: "day", // Vue journalière par défaut
      referenceDate: new Date(),

      loadEvents: async () => {
        if (get().status === "loading") return;
        set({ status: "loading" });

        try {
          const events = await eventsApi.list();
          set({ events: events.sort(byStart), status: "ready" });
        } catch (error) {
          console.error("Erreur lors du chargement des évènements:", error);
          set({ status: "error" });
        }
      },

      createEvents: async (inputs) => {
        const created = await eventsApi.create(inputs);
        set((state) => ({ events: [...state.events, ...created].sort(byStart) }));
        return created;
      },

      updateEvent: async (eventId, updates) => {
        const updated = await eventsApi.update(eventId, updates);
        set((state) => ({
          events: state.events.map((evt) => (evt.id === eventId ? updated : evt)).sort(byStart),
        }));
        return updated;
      },

      deleteEvent: async (eventId) => {
        await eventsApi.remove(eventId);
        set((state) => ({ events: state.events.filter((evt) => evt.id !== eventId) }));
      },

      reset: () => set({ events: [], status: "idle" }),

      setViewMode: (mode) => set({ viewMode: mode }),
      setReferenceDate: (date) => set({ referenceDate: date }),
      goToToday: () => set({ referenceDate: new Date() }),
    }),
    {
      name: "voice-planner-calendar",
      partialize: (state) => ({
        viewMode: state.viewMode,
        referenceDate: state.referenceDate,
      }),
      // On ne relit que les préférences d'affichage, en les validant : les
      // anciennes versions stockaient aussi les évènements et une vue « year ».
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as { viewMode?: unknown; referenceDate?: unknown };
        const referenceDate = new Date(saved.referenceDate as string);

        return {
          ...current,
          viewMode: VIEW_MODES.includes(saved.viewMode as CalendarViewMode)
            ? (saved.viewMode as CalendarViewMode)
            : saved.viewMode === "year"
              ? "month"
              : current.viewMode,
          referenceDate: isNaN(referenceDate.getTime()) ? current.referenceDate : referenceDate,
        };
      },
    }
  )
);
