/**
 * @file route.ts
 * @description API Route pour récupérer la conversation actuelle et ses messages
 *
 * Endpoint:
 * - GET /api/conversations/current : Récupère la dernière conversation et ses messages
 */

import { NextResponse } from "next/server";
import { jsonError, withAuth } from "@/lib/api/withAuth";

/**
 * GET /api/conversations/current
 * Récupère la dernière conversation (créée si aucune n'existe) et tous ses messages
 */
export const GET = withAuth({ label: "conversations/current" }, async ({ user, supabase }) => {
  const latest = await supabase
    .from("conversations")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (latest.error) {
    console.error("Erreur Supabase:", latest.error);
    return jsonError("Erreur lors de la récupération de la conversation", 500);
  }

  let conversation = latest.data;
  if (!conversation) {
    const created = await supabase
      .from("conversations")
      .insert({ user_id: user.id, title: null })
      .select()
      .single();

    if (created.error) {
      console.error("Erreur Supabase:", created.error);
      return jsonError("Erreur lors de la création de la conversation", 500);
    }
    conversation = created.data;
  }

  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversation.id)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Erreur Supabase:", error);
    return jsonError("Erreur lors de la récupération des messages", 500);
  }

  const messages = (data || []).map((msg) => ({
    id: msg.id,
    role: msg.role,
    content: msg.content,
    createdAt: msg.created_at,
  }));

  return NextResponse.json({ conversation, messages });
});
