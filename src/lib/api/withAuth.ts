/**
 * @file withAuth.ts
 * @description Socle commun des route handlers authentifiés.
 *
 * Chaque route protégée répète les mêmes gardes : Supabase configuré,
 * utilisateur connecté, quota respecté, erreurs inattendues masquées.
 * `withAuth` les applique une fois et passe au handler un contexte prêt à l'emploi.
 */

import { NextResponse } from "next/server";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { checkRateLimit, type RateLimitOptions } from "@/lib/rate-limit";
import { DEV_USER, isAuthBypassEnabled, warnAuthBypass } from "@/lib/devAuthBypass";
import { createMemorySupabase } from "@/lib/dev/memorySupabase";

type ServerClient = Awaited<ReturnType<typeof createClient>>;
type AuthUser = NonNullable<
  Awaited<ReturnType<ServerClient["auth"]["getUser"]>>["data"]["user"]
>;

export interface AuthedContext<P> {
  request: Request;
  user: AuthUser;
  supabase: ServerClient;
  params: P;
}

interface WithAuthOptions {
  /** Nom de la route, pour les logs serveur */
  label: string;
  /** Quota par utilisateur ; `key` est préfixé à l'id de l'utilisateur */
  rateLimit?: RateLimitOptions & { key: string };
}

export function jsonError(message: string, status: number, headers?: HeadersInit) {
  return NextResponse.json({ error: message }, { status, headers });
}

/**
 * Lit le corps JSON de la requête. Renvoie `undefined` s'il est absent ou invalide.
 */
export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/**
 * Identifie l'appelant et fournit son client de données, ou la réponse d'erreur.
 */
async function resolveSession(): Promise<{ user: AuthUser; supabase: ServerClient } | Response> {
  // Accès provisoire de développement : identité de façade et données en
  // mémoire. Inopérant en production (voir lib/devAuthBypass.ts).
  if (isAuthBypassEnabled()) {
    warnAuthBypass();
    return {
      user: DEV_USER as unknown as AuthUser,
      supabase: createMemorySupabase() as unknown as ServerClient,
    };
  }

  if (!isSupabaseConfigured()) {
    return jsonError("Supabase n'est pas configuré.", 503);
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return jsonError("Non autorisé", 401);
  }
  return { user, supabase };
}

export function withAuth<P = object>(
  options: WithAuthOptions,
  handler: (context: AuthedContext<P>) => Promise<Response>
) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    try {
      const session = await resolveSession();
      if (session instanceof Response) return session;
      const { user, supabase } = session;

      if (options.rateLimit) {
        const { key, ...limits } = options.rateLimit;
        const rate = checkRateLimit(`${key}:${user.id}`, limits);
        if (!rate.allowed) {
          return jsonError("Trop de requêtes, réessayez dans quelques instants.", 429, {
            "Retry-After": String(rate.retryAfterSeconds),
          });
        }
      }

      return await handler({ request, user, supabase, params: await context.params });
    } catch (error) {
      // Le détail reste dans les logs serveur : le renvoyer exposerait la structure interne.
      console.error(`Erreur API ${options.label}:`, error);
      return jsonError("Erreur serveur", 500);
    }
  };
}
