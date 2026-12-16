import { erreur, limite, lireJson, ok, protege } from "@/server/http";
import { q } from "@/server/db";
import { depuisMural } from "@/lib/temps";
import { calculerTrajets } from "@/server/trajets";

/** Ajout à la main (sans Lumia) : la personne garde la main sur son agenda. */
export const POST = protege(async (req, u) => {
  const trop = limite(`evt:${u.id}`, 60, 60_000); if (trop) return trop;
  const c = await lireJson<{ titre?: unknown; debut?: unknown; fin?: unknown; lieu?: unknown }>(req);
  const texte = (v: unknown) => (typeof v === "string" ? v : "");
  const titre = texte(c?.titre).trim().slice(0, 120);
  const debut = depuisMural(texte(c?.debut)), fin = depuisMural(texte(c?.fin));
  if (!titre) return erreur("Donnez un titre.");
  if (!debut || !fin || fin <= debut) return erreur("Vérifiez les heures : la fin doit venir après le début.");
  const lieu = texte(c?.lieu).trim().slice(0, 200) || null;
  const r = await q("INSERT INTO evenements (utilisateur, titre, debut, fin, origine, lieu) VALUES ($1,$2,$3,$4,'moi',$5) RETURNING id", [u.id, titre, debut, fin, lieu]);
  // Le trajet tout de suite, sans faire attendre la réponse (sinon le passage de la minute le fera).
  if (lieu) calculerTrajets(u.id, 3).catch((e) => console.error("[trajets]", (e as Error).message));
  return ok(r[0], 201);
});
