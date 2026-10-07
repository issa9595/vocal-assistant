/**
 * @file devAuthBypass.ts
 * @description ACCES PROVISOIRE DE DEVELOPPEMENT — accès à l'app sans compte.
 *
 * Deux verrous, volontairement redondants :
 *
 *   1. NODE_ENV !== "production" : même si la variable est posée sur le VPS,
 *      le contournement N'EST PAS honoré par un build de production.
 *   2. AUTH_BYPASS=true, à poser à la main dans `.env` (jamais commité).
 *      Absente, tout se comporte normalement.
 *
 * Tant qu'il est actif :
 *   - le middleware laisse entrer sur /app sans session ;
 *   - les routes API servent une identité de façade ;
 *   - les données vivent en mémoire du serveur de dev (lib/dev/memorySupabase.ts),
 *     car celles de Supabase sont protégées par RLS et exigent une vraie
 *     session. La base réelle n'est donc ni lue ni modifiée.
 *
 * POUR REACTIVER LA SECURITE : retirer AUTH_BYPASS du `.env`.
 * POUR SUPPRIMER CE MONTAGE : effacer ce fichier, lib/dev/memorySupabase.ts,
 * et leurs appels dans middleware.ts et lib/api/withAuth.ts.
 */

type Env = Record<string, string | undefined>;

/** Vrai si l'accès sans compte est actif. Toujours faux en production. */
export function isAuthBypassEnabled(env: Env = process.env): boolean {
  return env.NODE_ENV !== "production" && env.AUTH_BYPASS === "true";
}

/** L'identité de façade servie pendant le contournement. */
export const DEV_USER = {
  id: "00000000-0000-0000-0000-000000000000",
  email: "accès provisoire (sécurité désactivée)",
} as const;

let warned = false;

/** Signale le contournement dans les journaux : un bypass silencieux est un bypass qu'on oublie. */
export function warnAuthBypass(): void {
  if (warned) return;
  warned = true;
  console.warn(
    "[auth] ACCES PROVISOIRE ACTIF : la vérification d'identité est contournée et les " +
      "données sont en mémoire (Supabase n'est pas utilisé). " +
      "Retirer AUTH_BYPASS du .env pour rétablir la sécurité."
  );
}
