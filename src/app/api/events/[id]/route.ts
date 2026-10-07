/**
 * @file route.ts
 * @description API Route pour gérer un événement spécifique
 *
 * Endpoints:
 * - PUT /api/events/[id] : Met à jour un événement
 * - DELETE /api/events/[id] : Supprime un événement
 */

import { NextResponse } from "next/server";
import { jsonError, readJsonBody, withAuth } from "@/lib/api/withAuth";
import { EVENTS_WRITE_RATE_LIMIT, parseEventUpdate, rowToEvent } from "@/lib/api/events";

type Params = { id: string };

/**
 * PUT /api/events/[id]
 * Met à jour un événement
 */
export const PUT = withAuth<Params>(
  { label: "events", rateLimit: EVENTS_WRITE_RATE_LIMIT },
  async ({ request, user, supabase, params }) => {
    const parsed = parseEventUpdate(await readJsonBody(request));
    if (!parsed.ok) {
      return jsonError(parsed.error, 400);
    }

    const { data, error } = await supabase
      .from("calendar_events")
      .update(parsed.value)
      .eq("id", params.id)
      .eq("user_id", user.id)
      .select()
      .maybeSingle();

    if (error) {
      console.error("Erreur Supabase:", error);
      return jsonError("Erreur lors de la mise à jour de l'événement", 500);
    }
    if (!data) {
      return jsonError("Événement non trouvé", 404);
    }

    return NextResponse.json({ event: rowToEvent(data) });
  }
);

/**
 * DELETE /api/events/[id]
 * Supprime un événement
 */
export const DELETE = withAuth<Params>(
  { label: "events", rateLimit: EVENTS_WRITE_RATE_LIMIT },
  async ({ user, supabase, params }) => {
    const { error } = await supabase
      .from("calendar_events")
      .delete()
      .eq("id", params.id)
      .eq("user_id", user.id);

    if (error) {
      console.error("Erreur Supabase:", error);
      return jsonError("Erreur lors de la suppression de l'événement", 500);
    }

    return NextResponse.json({ success: true });
  }
);
