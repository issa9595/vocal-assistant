/**
 * @file route.ts
 * @description API Route pour la suppression du compte utilisateur (AUTH-04, RGPD art. 17).
 *
 * Endpoint :
 * - DELETE /api/account : supprime le compte et toutes les données associées
 *
 * La suppression est déléguée à la fonction Postgres `delete_my_account()`
 * (security definer, cf. supabase/migrations/20260909131931_delete_account.sql) :
 * elle purge les 3 tables métier puis la ligne `auth.users`, en une transaction.
 *
 * Ce découpage évite d'introduire la clé `service_role` dans le runtime : cette
 * clé contourne RLS, socle de sécurité de l'app. La fonction, elle, ne peut agir
 * que sur `auth.uid()` — l'appelant ne peut supprimer que son propre compte.
 */

import { NextResponse } from "next/server";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";

/** Quota volontairement serré : une suppression de compte n'est pas une action répétée. */
const DELETE_LIMIT = 3;
const DELETE_WINDOW_MS = 60 * 60 * 1000;

/**
 * DELETE /api/account
 * Supprime définitivement le compte de l'utilisateur authentifié et ses données.
 */
export async function DELETE() {
  try {
    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Supabase n'est pas configuré." },
        { status: 503 }
      );
    }

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }

    const rate = checkRateLimit(`account-delete:${user.id}`, {
      limit: DELETE_LIMIT,
      windowMs: DELETE_WINDOW_MS,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Trop de tentatives. Réessayez plus tard." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const { error } = await supabase.rpc("delete_my_account");

    if (error) {
      // Le détail Postgres reste dans les logs serveur : le renvoyer au client
      // exposerait la structure du schéma.
      console.error("Erreur suppression compte:", error);
      return NextResponse.json(
        { error: "Erreur lors de la suppression du compte" },
        { status: 500 }
      );
    }

    // Le compte n'existe plus : on purge le cookie de session pour que le
    // middleware ne tente pas de rafraîchir un jeton devenu orphelin.
    await supabase.auth.signOut();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erreur API account:", error);
    return NextResponse.json(
      { error: "Erreur serveur" },
      { status: 500 }
    );
  }
}
