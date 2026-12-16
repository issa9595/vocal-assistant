import { erreur, estUuid, lireJson, ok, protege } from "@/server/http";
import { q } from "@/server/db";
import { depuisMural } from "@/lib/temps";
import { calculerTrajets, SQL_RAZ_TRAJET } from "@/server/trajets";

export const PATCH = protege(async (req, u, ctx) => {
  const { id } = await ctx.params;
  if (!estUuid(id)) return erreur("Évènement introuvable.", 404);
  const c = await lireJson<{ titre?: unknown; debut?: unknown; fin?: unknown; fait?: unknown; lieu?: unknown }>(req);
  const texteOuRien = (v: unknown) => (v === undefined || typeof v === "string");
  if (!c || !texteOuRien(c.titre) || !texteOuRien(c.debut) || !texteOuRien(c.fin) || !(c.fait === undefined || typeof c.fait === "boolean") || !texteOuRien(c.lieu)) return erreur("Données illisibles.");
  const [e] = await q<{ titre: string; debut: Date; fin: Date; fait: boolean; lieu: string | null }>("SELECT titre, debut, fin, fait, lieu FROM evenements WHERE id = $1 AND utilisateur = $2", [id, u.id]);
  if (!e) return erreur("Évènement introuvable.", 404);
  const titre = typeof c.titre === "string" ? c.titre.trim().slice(0, 120) : e.titre;
  const debut = typeof c.debut === "string" ? depuisMural(c.debut) : e.debut;
  const fin = typeof c.fin === "string" ? depuisMural(c.fin) : e.fin;
  if (!titre || !debut || !fin || fin <= debut) return erreur("Vérifiez le titre et les heures.");
  const lieu = typeof c.lieu === "string" ? (c.lieu.trim().slice(0, 200) || null) : e.lieu;
  const lieuChange = lieu !== e.lieu, heureChange = debut.getTime() !== new Date(e.debut).getTime();
  // Un autre lieu : trajet à recalculer. Une autre heure : les rappels repartent pour la nouvelle heure.
  await q(`UPDATE evenements SET titre = $1, debut = $2, fin = $3, fait = $4, lieu = $7
           ${lieuChange ? `, lieu_lat = NULL, lieu_lon = NULL, ${SQL_RAZ_TRAJET}` : ""}${heureChange ? ", rappel_envoye = NULL, depart_envoye = NULL" : ""}
           WHERE id = $5 AND utilisateur = $6`, [titre, debut, fin, typeof c.fait === "boolean" ? c.fait : e.fait, id, u.id, lieu]);
  if (lieuChange && lieu) calculerTrajets(u.id, 3).catch((x) => console.error("[trajets]", (x as Error).message));
  return ok({ ok: true });
});

export const DELETE = protege(async (_req, u, ctx) => {
  const { id } = await ctx.params;
  if (!estUuid(id)) return erreur("Évènement introuvable.", 404);
  await q("DELETE FROM evenements WHERE id = $1 AND utilisateur = $2", [id, u.id]);
  return ok({ ok: true });
});
