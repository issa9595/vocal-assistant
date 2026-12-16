import { erreur, limite, lireJson, ok, protege } from "@/server/http";
import { ajouterCourses, COURSES_MAX, decouper, listerCourses, retirerCoches } from "@/server/courses";

export const GET = protege(async (_req, u) => ok({ articles: await listerCourses(u.id) }));

/** Ajouter un ou plusieurs articles (« lait, œufs et pain »). */
export const POST = protege(async (req, u) => {
  const trop = limite(`courses:${u.id}`, 60, 60_000); if (trop) return trop;
  const c = await lireJson<{ texte?: unknown }>(req);
  const textes = decouper(c?.texte);
  if (!textes.length) return erreur("Écrivez ce qu'il faut acheter.");
  const faits = await ajouterCourses(u.id, textes);
  if (faits === null) return erreur(`Votre liste est pleine (${COURSES_MAX} articles). Retirez ceux qui sont achetés.`, 409);
  return ok({ ajoutes: faits, articles: await listerCourses(u.id) }, 201);
});

/** Retirer les articles cochés (ceux qui sont dans le panier). */
export const DELETE = protege(async (_req, u) => ok({ retires: await retirerCoches(u.id), articles: await listerCourses(u.id) }));
