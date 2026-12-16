import { NextResponse } from "next/server";
import { erreur, limite, lireJson, ok, protege } from "@/server/http";
import { q, transaction } from "@/server/db";
import { codeErreur, comprendre, MEMOIRE_VIDE, type Comprehension } from "@/server/gemini";
import { agendaProche, construire, enregistrer } from "@/server/propositions";
import { accuserReception, appliquer, lier, lireProfil, verrouPersonne, type Effet } from "@/server/memoire";
import { journal } from "@/server/http";
import { ajouterCourses, COURSES_MAX, enumerer } from "@/server/courses";
import { ajouterDepenses, budgetMensuel, totalDuMois } from "@/server/budget";
import { euros, moisDe, NOMS_CATEGORIES } from "@/lib/budget";
import { jourCle } from "@/lib/temps";

/**
 * Plafonds du jour, comptés EN BASE : ils survivent aux redéploiements. Le quota gratuit de Gemini
 * est COMMUN à tout le projet (15 appels par minute, 500 par jour, remis à zéro à minuit heure du
 * Pacifique) : on garde une marge.
 */
const LIMITE_JOUR_COMPTE = 60;
const LIMITE_JOUR_TOUS = 450;
const JOUR_PACIFIQUE = "(now() AT TIME ZONE 'America/Los_Angeles')::date";

const refus = (message: string) => NextResponse.json({ erreur: message }, { status: 429, headers: { "Retry-After": "60" } });

/**
 * Plafonds du jour, comptés dans usage_assistant (et non sur les messages, qu'un « oublie » ou la
 * suppression du compte effacent). Le compteur avance AVANT l'appel à Gemini.
 */
async function plafondDuJour(u: string): Promise<NextResponse | null> {
  // Sous verrou : deux demandes simultanées au seuil ne passent pas toutes les deux.
  const refuse = await transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(424242)");
    const [r] = (await c.query<{ moi: number; tous: number }>(
      `SELECT coalesce(sum(n) FILTER (WHERE utilisateur = $1), 0)::int AS moi, coalesce(sum(n), 0)::int AS tous
       FROM usage_assistant WHERE jour = ${JOUR_PACIFIQUE}`, [u])).rows;
    if (r.moi >= LIMITE_JOUR_COMPTE) return "Vous avez beaucoup parlé à Lumia aujourd'hui : la limite du jour est atteinte. À demain !";
    if (r.tous >= LIMITE_JOUR_TOUS) return "Lumia a atteint sa limite du jour pour tout le monde. Réessayez demain.";
    await c.query(`INSERT INTO usage_assistant (jour, utilisateur, n) VALUES (${JOUR_PACIFIQUE}, $1, 1)
                   ON CONFLICT (jour, utilisateur) DO UPDATE SET n = usage_assistant.n + 1`, [u]);
    // Gardé 3 jours (aujourd'hui et les deux précédents) ; le script de nuit purge aussi.
    await c.query(`DELETE FROM usage_assistant WHERE jour < ${JOUR_PACIFIQUE} - 2`);
    return null;
  });
  return refuse ? refus(refuse) : null;
}

/** Le message à dire quand Gemini ne répond pas, selon la raison (une panne durable n'est pas « un instant »). */
function horsService(e: unknown): Comprehension {
  const code = codeErreur(e);
  const brut = String((e as Error)?.message ?? "");
  const reponse = (e as Error)?.name === "AbortError" || /aborted|timeout/i.test(brut)
    ? "Je mets trop de temps à répondre. Réessayez dans un instant."
    : code === 429 && /per ?day|PerDay|daily/i.test(brut)
      ? "J'ai atteint ma limite du jour. Réessayez demain."
      : code === 429
        ? "Je suis très demandée en ce moment et j'ai atteint ma limite. Réessayez dans une minute."
        : code === 400 || code === 401 || code === 403
          ? "Je ne suis pas joignable pour le moment, à cause d'un problème de configuration de mon côté. Réessayez plus tard."
          : "Je n'arrive pas à joindre mon modèle de langage. Réessayez dans un instant.";
  return { intention: { genre: "reponse", reponse }, memoire: MEMOIRE_VIDE };
}

/** Une phrase de la personne : Lumia comprend, retient, propose, et n'écrit rien dans l'agenda sans accord. */
export const POST = protege(async (req, u) => {
  // Le texte d'abord : un envoi vide ne consomme ni la limite ni le crédit du jour.
  const c = await lireJson<{ texte?: unknown }>(req);
  const texte = (typeof c?.texte === "string" ? c.texte : "").trim().slice(0, 800);
  if (!texte) return erreur("Dites ou écrivez ce qui vous attend.");
  const trop = limite(`assistant:${u.id}`, 12, 60_000)
    ?? limite("assistant-tous", 14, 60_000, "Lumia est très demandée en ce moment. Réessayez dans une minute.")
    ?? await plafondDuJour(u.id);
  if (trop) return trop;
  const maintenant = new Date();
  const [agenda, historique, profil] = await Promise.all([
    agendaProche(u.id, maintenant),
    q<{ auteur: "moi" | "lumia"; texte: string; cree: Date }>(
      // Sans les messages d'une santé qui attend encore l'accord : ils ne partent pas chez Google avant le « oui ».
      `SELECT auteur, texte, cree FROM messages m WHERE utilisateur = $1 AND cree > now() - interval '6 hours'
       AND cree > coalesce((SELECT memoire_coupee FROM utilisateurs WHERE id = $1), '-infinity')
       AND NOT EXISTS (SELECT 1 FROM traces t JOIN fiches f ON f.id = t.fiche WHERE t.message = m.id AND f.statut = 'attente_accord')
       ORDER BY cree`, [u.id]),
    lireProfil(u.id),
  ]);
  const [source] = await q<{ id: string }>("INSERT INTO messages (utilisateur, auteur, texte) VALUES ($1,'moi',$2) RETURNING id", [u.id, texte]);

  let compris: Comprehension;
  try { compris = await comprendre(texte, maintenant, agenda, historique, profil.ia); }
  catch (e) { console.error("[gemini]", journal(e)); compris = horsService(e); }

  // La mémoire peut ajouter une question (accord santé, contradiction sur un fait) à la réponse.
  // Si elle échoue, la demande reste servie, et la personne le sait.
  let effet: Effet | null = null;
  try { effet = await appliquer(u.id, compris.memoire, profil, source.id); }
  catch (e) { console.error("[memoire]", journal(e)); }
  const m = compris.memoire;
  const memoireDemandee = m.retenir.length + m.contradictions.length + m.oublier.length > 0 || m.oublier_tout || m.trancher !== null || m.accord_sante !== null;
  const construit = await construire(u.id, compris.intention, maintenant);
  // La liste de courses s'écrit directement (rien à valider, tout se retire d'un geste) ; la phrase dit ce qui a VRAIMENT été ajouté.
  let courses = "";
  if (compris.courses?.length) {
    try {
      const faits = await ajouterCourses(u.id, compris.courses);
      courses = faits === null ? `Votre liste de courses est pleine (${COURSES_MAX} articles) : retirez ceux qui sont achetés.`
        : faits.length ? `J'ai ajouté ${enumerer(faits)} à votre liste de courses.` : "C'est déjà sur votre liste de courses.";
    } catch (e) { console.error("[courses]", journal(e)); courses = "Je n'ai pas pu mettre à jour votre liste de courses : réessayez dans un instant."; }
  }
  // Les dépenses aussi s'écrivent directement (elles se retirent d'un geste sur la page Budget).
  let budget = "";
  if (compris.depenses?.length) {
    try {
      const n = await ajouterDepenses(u.id, compris.depenses);
      const mois = moisDe(jourCle(maintenant));
      const [total, plafond] = await Promise.all([totalDuMois(u.id, mois), budgetMensuel(u.id)]);
      const dites = compris.depenses.slice(0, n).map((d) => `${euros(d.montant_cts)} (${NOMS_CATEGORIES[d.categorie].toLowerCase()})`).join(", ");
      budget = !n ? "Je n'ai pas pu noter cette dépense : vous en avez déjà beaucoup ce mois-ci."
        : `J'ai noté ${dites}. Ce mois-ci : ${euros(total)}${plafond ? ` sur ${euros(plafond)}` : " dépensés"}.`;
    } catch (e) { console.error("[budget]", journal(e)); budget = "Je n'ai pas pu noter cette dépense : réessayez dans un instant."; }
  } else if (compris.depenseSansMontant) budget = "Combien avez-vous dépensé exactement ?";
  let reponse = [courses, budget, compris.intention.reponse || (effet ? accuserReception(effet) : ""), effet?.question].filter(Boolean).join(" ");
  if (!effet && memoireDemandee) reponse = [reponse, "Je n'ai pas pu mettre à jour ce que je sais de vous : redites-le-moi dans un instant."].filter(Boolean).join(" ");
  const valide = construit && !("impossible" in construit) ? construit : null;
  // La demande d'agenda est impossible : on le dit, sans taire les courses déjà ajoutées.
  if (construit && "impossible" in construit) reponse = [courses, budget, construit.impossible].filter(Boolean).join(" ");
  if (valide?.alerte) reponse = [reponse, valide.alerte].filter(Boolean).join(" ");
  if (valide?.genre === "plan" && "etapes" in valide.contenu) {
    const manque = valide.contenu.etapes.filter((e) => !e.place).length;
    if (manque) reponse += ` Je n'ai pas trouvé de créneau libre pour ${manque === 1 ? "une étape" : `${manque} étapes`} : à vous de me dire où la mettre.`;
  }
  reponse ||= "Je n'ai pas bien compris. Pouvez-vous reformuler ?";

  // La proposition et la réponse de Lumia s'écrivent ensemble, ou pas du tout.
  const { message, proposition } = await transaction(async (t) => {
    // Après un oubli ou une écriture concurrente de la mémoire : on passe après, sur un état validé.
    await verrouPersonne(t, u.id);
    const p = construit && !("impossible" in construit) ? await enregistrer(t, u.id, construit) : null;
    const [ecrit] = (await t.query("INSERT INTO messages (utilisateur, auteur, texte, proposition) VALUES ($1,'lumia',$2,$3) RETURNING id, auteur, texte, proposition, cree", [u.id, reponse, p?.id ?? null])).rows;
    // La réponse redit ce qui vient d'être retenu : elle partira avec ces fiches.
    if (effet?.fiches.length) await lier(t, u.id, ecrit.id, effet.fiches);
    // Une réponse écrite après un oubli, un refus ou un retrait de SANTÉ peut la redire : elle n'est pas
    // relue non plus (la coupure passe après elle). Pour un oubli ordinaire, la réponse reste relue :
    // sinon la question qu'elle pose (« quel jour ? ») serait perdue au message suivant.
    // Une fiche que le modèle a vue (ou touchée dans ce tour) a disparu ailleurs entre-temps (oubli ou
    // retrait dans un autre onglet) : la réponse, qui peut la redire, n'est pas relue non plus. Un oubli ou
    // un « ne vaut plus » demandé dans CE message n'en fait pas partie : sa question (« à quelle heure ? »)
    // reste comprise.
    const oubliesIci = new Set(effet?.effacees ?? []);
    const vues = [...new Set([...profil.fiches.map((f) => f.id), ...(effet?.fiches ?? [])])].filter((id) => !oubliesIci.has(id));
    const presentes = vues.length ? (await t.query("SELECT 1 FROM fiches WHERE utilisateur = $1 AND id = ANY($2::uuid[])", [u.id, vues])).rowCount ?? 0 : 0;
    const disparues = vues.length - presentes;
    if (effet?.santeEffacee || disparues > 0)
      await t.query("UPDATE utilisateurs SET memoire_coupee = clock_timestamp() WHERE id = $1", [u.id]);
    return { message: ecrit, proposition: p };
  });
  return ok({ message, proposition });
});
