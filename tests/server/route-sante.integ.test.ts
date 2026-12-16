/**
 * Ce que la VRAIE route POST /api/assistant envoie au modèle après un effacement de santé (audit,
 * passe 27). comprendre() est remplacé par un faux qui enregistre ses arguments : zéro appel à Gemini.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const courant = { u: null as null | { id: string; email: string; prenom: string; ia_lue: boolean; accueil_fait: boolean; accord_sante: boolean | null } };
const file: { reponse: string; memoire: Record<string, unknown>; pendant?: () => Promise<void> }[] = [];
const vus: { message: string; historique: { auteur: string; texte: string }[]; profil: { fiches: { texte: string }[] } }[] = [];

vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: () => ({ allowed: true, remaining: 99, retryAfterSeconds: 0 }) }));
vi.mock("@/server/auth", async (orig) => ({ ...(await orig<object>()), utilisateurCourant: async () => courant.u }));
vi.mock("@/server/gemini", async (orig) => {
  const vrai = await orig<typeof import("@/server/gemini")>();
  return {
    ...vrai,
    comprendre: async (message: string, _m: Date, _a: unknown, historique: { auteur: string; texte: string }[], profil: { fiches: { texte: string }[] }) => {
      vus.push({ message, historique: historique.slice(-8), profil });
      const x = file.shift() ?? { reponse: "D'accord.", memoire: {} };
      if (x.pendant) await x.pendant();
      return { intention: { genre: "reponse", reponse: x.reponse }, memoire: { ...vrai.MEMOIRE_VIDE, ...x.memoire } };
    },
  };
});

const actif = process.env.LUMIA_TEST_DB === "1" && !!process.env.DATABASE_URL;
const fait = (texte: string, sante = false) => ({ genre: "fait", texte, citation: texte, sante });

describe.skipIf(!actif)("route assistant : ce qui repart chez le modèle après un effacement", async () => {
  const { q } = await import("@/server/db");
  const { POST } = await import("@/app/api/assistant/route");
  const { retirerAccordSante } = await import("@/server/memoire");
  const { enregistrerFormulaire } = await import("@/server/formulaire");

  const parler = async (texte: string, reponse = "D'accord.", memoire: Record<string, unknown> = {}, pendant?: () => Promise<void>) => {
    file.push({ reponse, memoire, pendant });
    const req = new NextRequest("https://lumia.test/api/assistant", { method: "POST", headers: { origin: "https://lumia.test", "x-forwarded-host": "lumia.test", "content-type": "application/json" }, body: JSON.stringify({ texte }) });
    const r = await POST(req, { params: Promise.resolve({}) });
    expect(r.status).toBe(200);
    return r.json();
  };
  /** Ce que le modèle reçoit au tour suivant (historique + fiches), en une chaîne. */
  const envoye = async () => { await parler("Quoi de prévu demain ?"); const v = vus[vus.length - 1]; return JSON.stringify([v.historique, v.profil.fiches]); };
  const stockes = async () => (await q<{ texte: string }>("SELECT texte FROM messages WHERE utilisateur = $1 ORDER BY cree", [courant.u!.id])).map((m) => m.texte);

  beforeEach(async () => {
    const [r] = await q<{ id: string }>("INSERT INTO utilisateurs (email, prenom, mdp_hash) VALUES ($1,'Essai','x') RETURNING id", [`p27-${Date.now()}-${Math.random()}@example.com`]);
    courant.u = { id: r.id, email: "x", prenom: "Essai", ia_lue: true, accueil_fait: true, accord_sante: null };
    file.length = 0; vus.length = 0;
  });

  const u = () => courant.u!.id;
  const accord = () => q("UPDATE utilisateurs SET accord_sante = true WHERE id = $1", [u()]);

  it("un message vide ne consomme pas le crédit du jour (audit du 02/12/2026)", async () => {
    const compte = async () => (await q<{ n: number }>("SELECT coalesce(sum(n), 0)::int AS n FROM usage_assistant WHERE utilisateur = $1", [u()]))[0].n;
    const avant = await compte();
    for (const texte of ["", "   ", 42]) {
      const req = new NextRequest("https://lumia.test/api/assistant", { method: "POST", headers: { origin: "https://lumia.test", "x-forwarded-host": "lumia.test", "content-type": "application/json" }, body: JSON.stringify({ texte }) });
      expect((await POST(req, { params: Promise.resolve({}) })).status).toBe(400);
    }
    expect(await compte()).toBe(avant);
    expect(vus.length).toBe(0);
  });

  it("« oublie tout » : la réponse qui redit la santé n'est pas relue", async () => {
    await accord();
    await parler("Je suis diabétique", "Noté, vous êtes diabétique.", { retenir: [fait("Est diabétique", true)] });
    await parler("Oublie tout", "C'est fait, j'ai oublié que vous êtes diabétique.", { oublier_tout: true });
    expect(await envoye()).not.toMatch(/diab/i);
  });

  it("oublier la fiche de santé : rien de relu", async () => {
    await accord();
    await parler("Je suis diabétique", "Noté, vous êtes diabétique.", { retenir: [fait("Est diabétique", true)] });
    await parler("Oublie que je suis diabétique", "C'est fait, j'ai oublié que vous êtes diabétique.", { oublier: [0] });
    expect(await envoye()).not.toMatch(/diab/i);
  });

  it("refus après attente : rien de relu", async () => {
    await parler("J'ai de l'asthme sévère", "Je retiens votre asthme ?", { retenir: [fait("Asthme sévère", true)] });
    await parler("Non", "Bien, je ne retiens pas votre asthme.", { accord_sante: false });
    expect(await envoye()).not.toMatch(/asthme/i);
  });

  it("retrait dans Vos données pendant que le modèle réfléchit à une santé", async () => {
    await accord();
    await parler("Je suis cœliaque", "Noté, cœliaque.", { retenir: [fait("Est cœliaque", true)] }, async () => { await retirerAccordSante(u()); });
    expect(await envoye()).not.toMatch(/cœliaque|coeliaque/i);
  });

  it("accord refusé, santé redite : non relue", async () => {
    await q("UPDATE utilisateurs SET accord_sante = false WHERE id = $1", [u()]);
    await parler("J'ai un traitement pour la thyroïde", "Je ne retiens pas votre thyroïde.", { retenir: [fait("Traitement thyroïde", true)] });
    expect(await envoye()).not.toMatch(/thyro/i);
  });

  it("santé du formulaire redite en conversation, puis case décochée : ni relue ni stockée", async () => {
    await enregistrerFormulaire(u(), { horaires: "9 h", sante_accord: true, sante: "Épilepsie" });
    await parler("Avec mon épilepsie je ne conduis pas", "Noté pour votre épilepsie.", { retenir: [fait("Santé : Épilepsie", true)] });
    await enregistrerFormulaire(u(), { horaires: "9 h", sante_accord: false, sante: "" });
    expect(await envoye()).not.toMatch(/épilep/i);
    expect((await stockes()).some((t) => /épilep/i.test(t))).toBe(false);
  });

  it("oubli de santé dans un AUTRE onglet pendant la réponse : la réponse qui la redit n'est pas relue", async () => {
    await accord();
    await parler("Je suis diabétique", "Noté, vous êtes diabétique.", { retenir: [fait("Est diabétique", true)] });
    await parler("Je peux manger quoi ce midi ?", "Comme vous êtes diabétique, évitez le sucre.", {},
      async () => { await parler("Oublie que je suis diabétique", "C'est oublié.", { oublier: [0] }); });
    expect(await envoye()).not.toMatch(/diab/i);
  });

  it("retrait dans un AUTRE onglet pendant une réponse qui redit la santé", async () => {
    await accord();
    await parler("Je suis allergique aux noix", "Noté, allergie aux noix.", { retenir: [fait("Allergique aux noix", true)] });
    await parler("Un dessert pour samedi ?", "Avec votre allergie aux noix, je propose une tarte aux pommes.", {},
      async () => { await retirerAccordSante(u()); });
    expect(await envoye()).not.toMatch(/noix/i);
  });

  it("oubli ordinaire dans un AUTRE onglet pendant une réponse qui le redit", async () => {
    await parler("Ma sœur s'appelle Léa", "Noté, Léa est votre sœur.", { retenir: [fait("Léa est sa sœur")] });
    await parler("Qui vient dimanche ?", "Léa, votre sœur, vient dimanche.", {},
      async () => { await parler("Oublie Léa", "C'est oublié.", { oublier: [0] }); });
    expect(await envoye()).not.toMatch(/Léa/);
  });

  it("oubli ordinaire dans CE message : la question de la réponse reste comprise au suivant", async () => {
    await parler("Ma sœur s'appelle Léa", "Noté.", { retenir: [fait("Léa est sa sœur")] });
    await parler("Oublie Léa et ajoute le dentiste", "« Dentiste » : quel jour et à quelle heure ?", { oublier: [0] });
    expect(await envoye()).toMatch(/quel jour/);
  });

  it("« cette règle ne vaut plus » (demande contre fiche) : la suite reste comprise", async () => {
    await parler("Pas de sport le vendredi", "Noté.", { retenir: [fait("Pas de sport le vendredi")] });
    await parler("Ajoute le tennis vendredi", "Vous m'aviez dit pas de sport le vendredi. Ce n'est plus le cas ?", { contradictions: [{ fiche: 0, nature: "demande", nouveau_texte: "Tennis vendredi", citation: "tennis vendredi", question: "Q ?" }] });
    await parler("Oui, cette règle ne vaut plus", "« Tennis » : à quelle heure ?", { trancher: "nouveau" });
    expect(await envoye()).toMatch(/à quelle heure/);
  });

  it("une santé déclarée « ne vaut plus » : plus relue", async () => {
    await accord();
    await parler("Je suis allergique aux cacahuètes", "Noté.", { retenir: [fait("Allergique aux cacahuètes", true)] });
    await parler("Fais un gâteau aux cacahuètes samedi", "Vous êtes allergique aux cacahuètes, ce n'est plus le cas ?", { contradictions: [{ fiche: 0, nature: "demande", nouveau_texte: "Gâteau aux cacahuètes", citation: "gâteau aux cacahuètes", question: "Q ?" }] });
    await parler("Non, plus allergique", "Très bien.", { trancher: "nouveau" });
    expect(await envoye()).not.toMatch(/allergique/i);
  });

  it("oubli dans ce tour d'une santé déjà retirée par un autre onglet : la réponse n'est pas relue", async () => {
    await accord();
    await parler("Je suis diabétique", "Noté, vous êtes diabétique.", { retenir: [fait("Est diabétique", true)] });
    await parler("Oublie que je suis diabétique", "C'est fait, j'ai oublié que vous êtes diabétique.", { oublier: [0] },
      async () => { await retirerAccordSante(u()); });
    expect(await envoye()).not.toMatch(/diab/i);
  });

  it("oubli ordinaire qui emporte en cascade une santé en conflit : la réponse n'est pas relue", async () => {
    await accord();
    await parler("Je cours le matin", "Noté.", { retenir: [fait("Court le matin")] });
    await parler("Mon genou est opéré, je ne cours plus", "Vous m'aviez dit courir le matin, ce n'est plus le cas ?",
      { contradictions: [{ fiche: 0, nature: "fait", nouveau_texte: "Genou opéré, ne court plus", citation: "mon genou est opéré", question: "Q ?", sante: true }] });
    await parler("Oublie que je cours le matin", "C'est oublié, et votre genou opéré aussi.", { oublier: [0] });
    expect(await envoye()).not.toMatch(/genou/i);
  });

  it("pose d'un déplacement dont le moment a disparu : 409, puis la proposition est écartée", async () => {
    const { POST: poserRoute } = await import("@/app/api/propositions/[id]/poser/route");
    const [e] = await q<{ id: string }>("INSERT INTO evenements (utilisateur, titre, debut, fin) VALUES ($1,'Dentiste', now() + interval '2 days', now() + interval '2 days 1 hour') RETURNING id", [u()]);
    const [p] = await q<{ id: string }>(
      `INSERT INTO propositions (utilisateur, genre, titre, contenu) VALUES ($1,'deplacement','Dentiste', jsonb_build_object('evenement_id', $2::text, 'titre', 'Dentiste',
        'ancien', jsonb_build_object('debut', now() + interval '2 days', 'fin', now() + interval '2 days 1 hour'),
        'nouveau', jsonb_build_object('debut', now() + interval '3 days', 'fin', now() + interval '3 days 1 hour'))) RETURNING id`, [u(), e.id]);
    await q("DELETE FROM evenements WHERE id = $1", [e.id]);
    const req = new NextRequest(`https://lumia.test/api/propositions/${p.id}/poser`, { method: "POST", headers: { origin: "https://lumia.test", "x-forwarded-host": "lumia.test", "content-type": "application/json" }, body: "{}" });
    const r = await poserRoute(req, { params: Promise.resolve({ id: p.id }) });
    expect(r.status).toBe(409);
    expect((await q<{ statut: string }>("SELECT statut FROM propositions WHERE id = $1", [p.id]))[0].statut).toBe("abandonnee");
  });

  it("santé en attente d'accord : ses messages ne partent pas avant le « oui »", async () => {
    await parler("Je suis enceinte de trois mois", "Je retiens ?", { retenir: [fait("Enceinte de trois mois", true)] });
    await parler("Ajoute la piscine mardi", "D'accord.");
    const v = vus[vus.length - 1];
    expect(JSON.stringify(v.historique)).not.toMatch(/enceinte/i);
  });

  it("P52 santé « ne vaut plus », puis retrait de l'accord : aucun message stocké ne la porte", async () => {
    await accord();
    await parler("Je suis allergique aux cacahuètes", "Noté, allergie aux cacahuètes.", { retenir: [fait("Allergique aux cacahuètes", true)] });
    await parler("Fais un gâteau aux cacahuètes samedi", "Vous êtes allergique aux cacahuètes, ce n'est plus le cas ?", { contradictions: [{ fiche: 0, nature: "demande", nouveau_texte: "Gâteau aux cacahuètes", citation: "gâteau aux cacahuètes", question: "Q ?" }] });
    await parler("Non, plus allergique", "Très bien.", { trancher: "nouveau" });
    await retirerAccordSante(u());
    const s = await stockes();
    expect(s.some((t) => /allergique aux cacahu/i.test(t))).toBe(false);
  });

  it("P52 santé nouvelle refusée par « garde l'ancien », puis retrait : aucun message stocké ne la porte", async () => {
    await accord();
    await parler("Je cours le matin", "Noté.", { retenir: [fait("Court le matin")] });
    await parler("J'ai une hernie discale, je ne cours plus", "Vous m'aviez dit courir le matin, ce n'est plus le cas ?",
      { contradictions: [{ fiche: 0, nature: "fait", nouveau_texte: "Hernie discale, ne court plus", citation: "j'ai une hernie discale", question: "Q ?", sante: true }] });
    await parler("Garde l'ancien", "D'accord, je garde : vous courez le matin.", { trancher: "ancien" });
    await retirerAccordSante(u());
    const s = await stockes();
    expect(s.some((t) => /hernie/i.test(t))).toBe(false);
  });

  it("P52 santé écartée par « garde l'ancien », puis retrait : plus relue", async () => {
    await accord();
    await parler("Je cours le matin", "Noté.", { retenir: [fait("Court le matin")] });
    await parler("J'ai une hernie discale, je ne cours plus", "Vous m'aviez dit courir le matin, ce n'est plus le cas ?",
      { contradictions: [{ fiche: 0, nature: "fait", nouveau_texte: "Hernie discale, ne court plus", citation: "j'ai une hernie discale", question: "Q ?", sante: true }] });
    await parler("Garde l'ancien", "D'accord.", { trancher: "ancien" });
    await retirerAccordSante(u());
    expect(await envoye()).not.toMatch(/hernie/i);
  });

  it("P52 santé (accord non donné) qui reprend une fiche ordinaire : passe par l'accord, pas relue", async () => {
    await parler("Je ne mange pas de gluten", "Noté.", { retenir: [fait("Ne mange pas de gluten")] });
    await parler("Je suis cœliaque, donc je ne mange pas de gluten", "Noté.", { retenir: [fait("Ne mange pas de gluten", true)] });
    const e = await envoye();
    expect(e).not.toMatch(/cœliaque|coeliaque/i);
  });
});
