/**
 * @file route.ts
 * @description API Route pour gérer les conversations et messages
 *
 * Endpoints:
 * - GET /api/conversations : Liste les conversations
 * - POST /api/conversations : Crée une nouvelle conversation
 */

import { NextResponse } from "next/server";
import { jsonError, readJsonBody, withAuth } from "@/lib/api/withAuth";

/** Taille max du titre d'une conversation. */
const MAX_TITLE_LENGTH = 200;

/**
 * GET /api/conversations
 * Liste les conversations de l'utilisateur
 */
export const GET = withAuth({ label: "conversations" }, async ({ user, supabase }) => {
  const { data, error } = await supabase
    .from("conversations")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Erreur Supabase:", error);
    return jsonError("Erreur lors de la récupération des conversations", 500);
  }

  return NextResponse.json({ conversations: data || [] });
});

/**
 * POST /api/conversations
 * Crée une nouvelle conversation
 */
export const POST = withAuth(
  {
    label: "conversations",
    rateLimit: { key: "conversations-write", limit: 30, windowMs: 60_000 },
  },
  async ({ request, user, supabase }) => {
    const body = await readJsonBody(request);
    const title = (body as { title?: unknown } | undefined)?.title;

    if (title !== undefined && title !== null) {
      if (typeof title !== "string" || title.length > MAX_TITLE_LENGTH) {
        return jsonError(`title invalide (chaîne de ${MAX_TITLE_LENGTH} caractères max)`, 400);
      }
    }

    const { data, error } = await supabase
      .from("conversations")
      .insert({
        user_id: user.id,
        title: title || null,
      })
      .select()
      .single();

    if (error) {
      console.error("Erreur Supabase:", error);
      return jsonError("Erreur lors de la création de la conversation", 500);
    }

    return NextResponse.json({ conversation: data });
  }
);
