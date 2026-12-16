import { erreur, limite, lireJson, ok, protege } from "@/server/http";
import { q } from "@/server/db";
import type { Reponses } from "@/server/accueil";
import { enregistrerFormulaire } from "@/server/formulaire";

/** Les réponses déjà données, pour préremplir le formulaire quand on y revient. */
export const GET = protege(async (_req, u) => {
  const [r] = await q<{ accueil_reponses: Reponses | null }>("SELECT accueil_reponses FROM utilisateurs WHERE id = $1", [u.id]);
  return ok({ reponses: r?.accueil_reponses ?? {}, accord_sante: u.accord_sante });
});

/** Formulaire d'accueil : rempli (fiches créées) ou passé. Dans les deux cas, il ne revient plus d'office. */
export const POST = protege(async (req, u) => {
  const trop = limite(`profil:${u.id}`, 10, 60_000); if (trop) return trop;
  const r = await lireJson<Reponses>(req);
  if (!r) return erreur("Réponses illisibles.");
  const { creees, plein } = await enregistrerFormulaire(u.id, r);
  return ok({ ok: true, fiches: creees, plein });
});
