/**
 * @file route.ts
 * @description API Route pour gérer les événements du calendrier
 *
 * Endpoints:
 * - GET /api/events : Liste les événements (avec filtres optionnels)
 * - POST /api/events : Crée un ou plusieurs événements
 */

import { NextResponse } from "next/server";
import { jsonError, readJsonBody, withAuth } from "@/lib/api/withAuth";
import { EVENTS_WRITE_RATE_LIMIT, parseNewEvents, rowToEvent } from "@/lib/api/events";

/**
 * GET /api/events
 * Liste les événements avec filtres optionnels (start, end)
 */
export const GET = withAuth({ label: "events" }, async ({ request, user, supabase }) => {
  const { searchParams } = new URL(request.url);
  const startParam = searchParams.get("start");
  const endParam = searchParams.get("end");

  let query = supabase
    .from("calendar_events")
    .select("*")
    .eq("user_id", user.id)
    .order("start_time", { ascending: true });

  if (startParam) {
    query = query.gte("start_time", startParam);
  }
  if (endParam) {
    query = query.lte("start_time", endParam);
  }

  const { data, error } = await query;

  if (error) {
    console.error("Erreur Supabase:", error);
    return jsonError("Erreur lors de la récupération des événements", 500);
  }

  return NextResponse.json({ events: (data || []).map(rowToEvent) });
});

/**
 * POST /api/events
 * Crée un ou plusieurs événements
 */
export const POST = withAuth(
  { label: "events", rateLimit: EVENTS_WRITE_RATE_LIMIT },
  async ({ request, user, supabase }) => {
    const parsed = parseNewEvents(await readJsonBody(request), user.id);
    if (!parsed.ok) {
      return jsonError(parsed.error, 400);
    }

    const { data, error } = await supabase
      .from("calendar_events")
      .insert(parsed.value)
      .select();

    if (error) {
      console.error("Erreur Supabase:", error);
      return jsonError("Erreur lors de la création des événements", 500);
    }

    return NextResponse.json({ events: (data || []).map(rowToEvent) });
  }
);
