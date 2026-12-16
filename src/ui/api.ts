"use client";
/** Appel à l'API de Lumia : JSON, erreurs lisibles, redirection vers la connexion si la session a expiré. */
export async function api<T = unknown>(chemin: string, options: { methode?: string; corps?: unknown } = {}): Promise<T> {
  const r = await fetch(chemin, {
    method: options.methode ?? (options.corps ? "POST" : "GET"),
    headers: options.corps ? { "Content-Type": "application/json" } : undefined,
    body: options.corps ? JSON.stringify(options.corps) : undefined,
    credentials: "same-origin",
  }).catch(() => { throw new Error("Pas de connexion pour le moment. Réessayez quand le réseau revient."); });
  if (r.status === 401 && chemin !== "/api/auth/connexion") { window.location.href = "/connexion"; throw new Error("Session expirée"); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d as { erreur?: string }).erreur ?? "Un souci est survenu. Réessayez.");
  return d as T;
}
