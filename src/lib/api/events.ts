/**
 * @file events.ts
 * @description Conversion et validation des évènements côté serveur,
 *              partagées par les routes /api/events.
 */

import type { CalendarEvent, EventSource } from "@/types/calendar";
import type { Database } from "@/lib/supabase/types";
import { isValidIsoDate } from "@/lib/dateHelpers";

type EventRow = Database["public"]["Tables"]["calendar_events"]["Row"];
type EventInsert = Database["public"]["Tables"]["calendar_events"]["Insert"];
type EventUpdate = Database["public"]["Tables"]["calendar_events"]["Update"];

/** Bornes anti-abus sur les écritures. */
export const MAX_EVENTS_PER_REQUEST = 50;
const MAX_TITLE_LENGTH = 300;
const MAX_TEXT_LENGTH = 2_000;

/** Quota d'écritures partagé par la création, la modification et la suppression. */
export const EVENTS_WRITE_RATE_LIMIT = { key: "events-write", limit: 60, windowMs: 60_000 };

const SOURCES: readonly EventSource[] = ["voice", "manual", "ai"];

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const newEventId = () => `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

/** Convertit une ligne `calendar_events` en évènement de l'application. */
export function rowToEvent(row: EventRow): CalendarEvent {
  return {
    id: row.id,
    title: row.title,
    start: new Date(row.start_time),
    end: new Date(row.end_time),
    createdAt: new Date(row.created_at),
    source: row.source || undefined,
    description: row.description || undefined,
    location: row.location || undefined,
    meta: row.meta ? (row.meta as { groupId?: string }) : undefined,
  };
}

const isValidTitle = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= MAX_TITLE_LENGTH;

/** Texte libre optionnel : absent, null ou chaîne bornée. */
const isValidOptionalText = (value: unknown): value is string | null | undefined =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.length <= MAX_TEXT_LENGTH);

const isSource = (value: unknown): value is EventSource =>
  SOURCES.includes(value as EventSource);

/** Ne conserve de `meta` que le groupId, seul champ connu. */
function parseMeta(value: unknown): { groupId?: string } | null {
  if (!value || typeof value !== "object") return null;
  const groupId = (value as { groupId?: unknown }).groupId;
  return typeof groupId === "string" && groupId.length <= MAX_TITLE_LENGTH ? { groupId } : null;
}

/**
 * Valide le corps de POST /api/events et prépare les lignes à insérer.
 * L'id et le user_id sont toujours fixés par le serveur.
 */
export function parseNewEvents(body: unknown, userId: string): Parsed<EventInsert[]> {
  const raw = (body as { events?: unknown } | undefined)?.events;
  const events = Array.isArray(raw) ? raw : [raw];

  if (events.length === 0 || events.length > MAX_EVENTS_PER_REQUEST) {
    return { ok: false, error: `Entre 1 et ${MAX_EVENTS_PER_REQUEST} évènements par requête` };
  }

  const rows: EventInsert[] = [];
  for (const event of events) {
    const e = event as Record<string, unknown> | null | undefined;
    if (
      !e ||
      !isValidTitle(e.title) ||
      !isValidOptionalText(e.description) ||
      !isValidOptionalText(e.location)
    ) {
      return { ok: false, error: "Évènement invalide (titre requis, tailles maximales dépassées)" };
    }
    if (!isValidIsoDate(e.start) || !isValidIsoDate(e.end)) {
      return { ok: false, error: "Évènement invalide (dates de début et de fin requises au format ISO)" };
    }

    rows.push({
      id: newEventId(),
      user_id: userId,
      title: e.title,
      start_time: e.start,
      end_time: e.end,
      description: e.description || null,
      location: e.location || null,
      source: isSource(e.source) ? e.source : "manual",
      meta: parseMeta(e.meta),
    });
  }

  return { ok: true, value: rows };
}

/**
 * Valide le corps de PUT /api/events/[id]. Seuls les champs fournis sont modifiés.
 */
export function parseEventUpdate(body: unknown): Parsed<EventUpdate> {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Body JSON invalide" };
  }
  const b = body as Record<string, unknown>;
  const update: EventUpdate = {};

  if (b.title !== undefined) {
    if (!isValidTitle(b.title)) return { ok: false, error: "title invalide" };
    update.title = b.title;
  }
  if (b.start !== undefined) {
    if (!isValidIsoDate(b.start)) return { ok: false, error: "start invalide (date ISO attendue)" };
    update.start_time = b.start;
  }
  if (b.end !== undefined) {
    if (!isValidIsoDate(b.end)) return { ok: false, error: "end invalide (date ISO attendue)" };
    update.end_time = b.end;
  }
  if (b.description !== undefined) {
    if (!isValidOptionalText(b.description)) return { ok: false, error: "description invalide" };
    update.description = b.description || null;
  }
  if (b.location !== undefined) {
    if (!isValidOptionalText(b.location)) return { ok: false, error: "location invalide" };
    update.location = b.location || null;
  }
  if (b.source !== undefined) {
    if (b.source !== null && !isSource(b.source)) return { ok: false, error: "source invalide" };
    update.source = b.source;
  }
  if (b.meta !== undefined) {
    update.meta = parseMeta(b.meta);
  }

  if (Object.keys(update).length === 0) {
    return { ok: false, error: "Aucun champ à mettre à jour" };
  }
  return { ok: true, value: update };
}
