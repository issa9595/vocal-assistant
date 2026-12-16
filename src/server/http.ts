/** Petits outils communs aux routes API. */
import { NextResponse, type NextRequest } from "next/server";
import { utilisateurCourant, type Utilisateur } from "./auth";
import { checkRateLimit } from "@/lib/rate-limit";

export const ok = (donnees: unknown, statut = 200) => NextResponse.json(donnees, { status: statut, headers: { "Cache-Control": "no-store" } });
export const erreur = (message: string, statut = 400) => ok({ erreur: message }, statut);

/** Refuse une écriture venue d'un autre site (défense CSRF, en plus du cookie SameSite=Lax). */
export function origineSure(req: NextRequest): boolean {
  if (req.method === "GET" || req.method === "HEAD") return true;
  const origine = req.headers.get("origin");
  if (!origine) return false;
  const hote = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try { return new URL(origine).host === hote; } catch { return false; }
}

/**
 * L'adresse du visiteur, pour les limites de débit. X-Real-IP est réécrit par Nginx Proxy Manager avec
 * l'adresse réelle : le visiteur ne peut pas le choisir (le conteneur n'a aucun port publié, tout passe par
 * NPM). À défaut, le DERNIER maillon de X-Forwarded-For, ajouté par le proxy ; le premier vient du
 * visiteur. CF-Connecting-IP n'est pas lu : sans Cloudflare devant le site, n'importe qui peut le remplir.
 */
export function ip(req: NextRequest): string {
  return (req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",").at(-1) ?? "inconnue").trim();
}

export function limite(cle: string, nombre: number, fenetreMs: number, message = "Trop de demandes d'un coup. Réessayez dans un instant."): NextResponse | null {
  const r = checkRateLimit(cle, { limit: nombre, windowMs: fenetreMs });
  if (r.allowed) return null;
  return NextResponse.json({ erreur: message }, { status: 429, headers: { "Retry-After": String(r.retryAfterSeconds) } });
}

export async function lireJson<T>(req: NextRequest): Promise<T | null> {
  try { return (await req.json()) as T; } catch { return null; }
}

type Gestion = (req: NextRequest, u: Utilisateur, ctx: { params: Promise<Record<string, string>> }) => Promise<NextResponse>;

/** Route réservée à une personne connectée, origine vérifiée. */
export function protege(gestion: Gestion) {
  return async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
    if (!origineSure(req)) return erreur("Origine refusée.", 403);
    const u = await utilisateurCourant();
    if (!u) return erreur("Connectez-vous pour continuer.", 401);
    try { return await gestion(req, u, ctx); }
    catch (e) { console.error("[api]", journal(e)); return erreur("Un souci de notre côté. Réessayez.", 500); }
  };
}

/**
 * Une erreur, pour les journaux, SANS son « detail » Postgres : une violation d'unicité y recopie la
 * valeur en cause, donc le texte d'une fiche (parfois de santé). Seuls le code et le message restent.
 */
export function journal(e: unknown): string {
  const x = e as { code?: string; message?: string; name?: string };
  return `${x?.name ?? "Erreur"}${x?.code ? ` ${x.code}` : ""} : ${String(x?.message ?? e).slice(0, 300)}`;
}

export const estUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
