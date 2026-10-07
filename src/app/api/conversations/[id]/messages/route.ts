/**
 * @file route.ts
 * @description API Route pour gérer les messages d'une conversation
 *
 * Endpoints:
 * - GET /api/conversations/[id]/messages : Récupère les messages
 * - POST /api/conversations/[id]/messages : Ajoute un message
 */

import { NextResponse } from "next/server";
import { jsonError, readJsonBody, withAuth } from "@/lib/api/withAuth";

type Params = { id: string };

/** Taille max d'un message stocké (anti-abus stockage). */
const MAX_CONTENT_LENGTH = 10_000;

/**
 * GET /api/conversations/[id]/messages
 * Récupère les messages d'une conversation
 */
export const GET = withAuth<Params>({ label: "messages" }, async ({ supabase, params }) => {
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", params.id)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Erreur Supabase:", error);
    return jsonError("Erreur lors de la récupération des messages", 500);
  }

  return NextResponse.json({ messages: data || [] });
});

/**
 * POST /api/conversations/[id]/messages
 * Ajoute un message à une conversation
 */
export const POST = withAuth<Params>(
  { label: "messages", rateLimit: { key: "messages-write", limit: 60, windowMs: 60_000 } },
  async ({ request, supabase, params }) => {
    const body = (await readJsonBody(request)) as { role?: unknown; content?: unknown } | undefined;
    const role = body?.role;
    const content = body?.content;

    if (!role || !content || typeof content !== "string") {
      return jsonError("role et content sont requis", 400);
    }
    if (content.length > MAX_CONTENT_LENGTH) {
      return jsonError(`content trop long (max ${MAX_CONTENT_LENGTH} caractères)`, 400);
    }
    if (role !== "user" && role !== "assistant") {
      return jsonError("role doit être 'user' ou 'assistant'", 400);
    }

    const { data, error } = await supabase
      .from("messages")
      .insert({
        conversation_id: params.id,
        role,
        content,
      })
      .select()
      .single();

    if (error) {
      console.error("Erreur Supabase:", error);
      return jsonError("Erreur lors de l'ajout du message", 500);
    }

    return NextResponse.json({ message: data });
  }
);
