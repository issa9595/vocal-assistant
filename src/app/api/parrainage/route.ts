import { erreur, limite, lireJson, ok, protege } from "@/server/http";
import { creerParrainage, listerParrainages, PARRAINAGE_MAX } from "@/server/invitations";

/** Les invitations du membre (état seulement : le code n'est jamais gardé en clair). */
export const GET = protege(async (_req, u) => {
  const liste = await listerParrainages(u.id);
  return ok({ max: PARRAINAGE_MAX, restantes: Math.max(0, PARRAINAGE_MAX - liste.length), invitations: liste });
});

/** Crée un lien d'invitation, montré une seule fois. note : pour qui (facultatif, 60 caractères). */
export const POST = protege(async (req, u) => {
  const trop = limite(`parrainage:${u.id}`, 10, 60 * 60_000); if (trop) return trop;
  const c = await lireJson<{ note?: unknown }>(req);
  const note = (typeof c?.note === "string" ? c.note : "").replace(/\s+/g, " ").trim().slice(0, 60);
  const code = await creerParrainage(u.id, note);
  if (!code) return erreur(`Vous avez déjà ${PARRAINAGE_MAX} invitations en cours ou utilisées pendant la bêta.`, 409);
  const base = process.env.URL_PUBLIQUE || "https://lumia.okavio.com";
  return ok({ code, lien: `${base}/inscription?code=${code}` }, 201);
});
