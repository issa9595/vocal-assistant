/**
 * @file calendar.ts
 * @description Types du calendrier.
 */

/** Origine d'un évènement */
export type EventSource = "voice" | "manual" | "ai";

/** Vues disponibles du calendrier */
export type CalendarViewMode = "day" | "week" | "month";

/**
 * Structure d'un évènement de calendrier
 *
 * @property id - Identifiant unique (généré par le serveur)
 * @property title - Nom de l'évènement
 * @property start - Date/heure de début
 * @property end - Date/heure de fin
 * @property createdAt - Date de création
 * @property source - Origine (voix, manuel ou IA)
 * @property description - Description optionnelle
 * @property location - Lieu optionnel
 * @property meta - Métadonnées optionnelles (ex: groupId pour relier plusieurs événements)
 */
export interface CalendarEvent {
  id: string;
  title: string;
  start: Date;
  end: Date;
  createdAt: Date;
  source?: EventSource;
  description?: string;
  location?: string;
  meta?: {
    groupId?: string; // Pour relier plusieurs événements à un même objectif (ex: "dîner lasagnes")
  };
}

/** Données nécessaires pour créer un évènement (l'id et createdAt viennent du serveur) */
export type NewCalendarEvent = Omit<CalendarEvent, "id" | "createdAt">;

/** Champs modifiables d'un évènement */
export type CalendarEventUpdate = Partial<NewCalendarEvent>;
