/**
 * La promesse centrale : poser puis annuler remet l'agenda EXACTEMENT comme avant, pour les 4 genres.
 * Plus : un plan à échéance lointaine ne pose pas d'étape sur un rendez-vous, et la connexion et la
 * réinitialisation (passe de relecture du 02/12/2026). Vraie base, zéro appel à Gemini.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/server/auth", async (orig) => ({ ...(await orig<object>()), ouvrirSession: async () => {} }));

const actif = process.env.LUMIA_TEST_DB === "1" && !!process.env.DATABASE_URL;
const JOUR = 86_400_000;

describe.skipIf(!actif)("poser puis annuler : l'agenda revient exactement à l'état d'avant", async () => {
  const { q, transaction } = await import("@/server/db");
  const P = await import("@/server/propositions");
  const { muralTexte } = await import("@/lib/temps");
  const { hacher, empreinte } = await import("@/server/auth");
  let u = "";

  const photo = async () => q("SELECT id, titre, debut, fin, origine, echeance, fait, proposition, cree FROM evenements WHERE utilisateur = $1 ORDER BY id", [u]);
  const evt = async (titre: string, debut: Date, minutes: number, extra: { fait?: boolean } = {}) =>
    (await q<{ id: string }>("INSERT INTO evenements (utilisateur, titre, debut, fin, fait) VALUES ($1,$2,$3,$4,$5) RETURNING id", [u, titre, debut, new Date(debut.getTime() + minutes * 60_000), extra.fait ?? false]))[0].id;
  // Une date ronde, à 10 h heure de Paris, dans `jours` jours.
  const a10h = (jours: number) => { const d = new Date(Date.now() + jours * JOUR); return new Date(`${muralTexte(d).slice(0, 10)}T10:00:00+01:00`); };
  const allerRetour = async (it: Parameters<typeof P.construire>[1]) => {
    const avant = await photo();
    const c = await P.construire(u, it, new Date());
    if (!c || "impossible" in c) throw new Error("construire : " + JSON.stringify(c));
    const p = await transaction((t) => P.enregistrer(t, u, c));
    await P.poser(u, p);
    expect(await photo()).not.toEqual(avant);
    await P.annuler(u, p);
    expect(await photo()).toEqual(avant);
  };

  beforeEach(async () => {
    await q("DELETE FROM utilisateurs WHERE email = 'annuler@essai.test'");
    u = (await q<{ id: string }>("INSERT INTO utilisateurs (email, prenom, mdp_hash) VALUES ('annuler@essai.test','Essai','x') RETURNING id"))[0].id;
    await evt("Dentiste", a10h(3), 60, { fait: true });
  });

  it("plan", async () => {
    await allerRetour({ genre: "plan", echeance: { titre: "Dîner", debut: muralTexte(a10h(5)).replace("T10:00", "T20:00"), duree_min: 120 }, etapes: [{ titre: "Courses", duree_min: 30 }, { titre: "Dessert", duree_min: 45 }], reponse: "" });
  });
  it("ajout", async () => {
    await allerRetour({ genre: "ajout", titre: "Coiffeur", debut: muralTexte(a10h(4)), duree_min: 30, reponse: "" });
  });
  it("déplacement", async () => {
    const id = await evt("Réunion", a10h(2), 60);
    await allerRetour({ genre: "deplacement", evenement_id: id, nouveau_debut: muralTexte(a10h(6)), reponse: "" });
  });
  it("suppression : le même évènement revient, même id, même « fait », même lien au plan", async () => {
    const id = await evt("Sport", a10h(2), 60, { fait: true });
    await q("UPDATE evenements SET proposition = NULL, origine = 'lumia' WHERE id = $1", [id]);
    await allerRetour({ genre: "suppression", evenement_id: id, reponse: "" });
  });

  const proposerPuisPoser = async (it: Parameters<typeof P.construire>[1], avantDePoser?: () => Promise<unknown>) => {
    const c = await P.construire(u, it, new Date());
    if (!c || "impossible" in c) throw new Error("construire : " + JSON.stringify(c));
    const p = await transaction((t) => P.enregistrer(t, u, c));
    if (avantDePoser) await avantDePoser();
    await P.poser(u, (await P.lire(u, p.id))!);
    return p.id;
  };
  const annulerId = async (id: string) => P.annuler(u, (await P.lire(u, id))!);

  it("suppression : un « fait » coché entre la proposition et la pose revient coché", async () => {
    const id = await evt("Dentiste bis", a10h(2), 60);
    const prop = await proposerPuisPoser({ genre: "suppression", evenement_id: id, reponse: "" },
      () => q("UPDATE evenements SET fait = true, debut = debut + interval '1 hour', fin = fin + interval '1 hour' WHERE id = $1", [id]));
    await annulerId(prop);
    const [e] = await q<{ fait: boolean; debut: Date }>("SELECT fait, debut FROM evenements WHERE id = $1", [id]);
    expect(e.fait).toBe(true);
    expect(e.debut.getTime()).toBe(a10h(2).getTime() + 3_600_000);
  });

  it("déplacement : une heure changée entre la proposition et la pose est celle qui revient", async () => {
    const id = await evt("Réunion bis", a10h(2), 60);
    const prop = await proposerPuisPoser({ genre: "deplacement", evenement_id: id, nouveau_debut: muralTexte(a10h(6)), reponse: "" },
      () => q("UPDATE evenements SET debut = debut + interval '2 hours', fin = fin + interval '2 hours' WHERE id = $1", [id]));
    await annulerId(prop);
    const [e] = await q<{ debut: Date }>("SELECT debut FROM evenements WHERE id = $1", [id]);
    expect(e.debut.getTime()).toBe(a10h(2).getTime() + 2 * 3_600_000);
  });

  it("une étape retirée d'un plan annulé entre-temps revient sans lien vers ce plan", async () => {
    const plan = await proposerPuisPoser({ genre: "plan", echeance: { titre: "Fête", debut: muralTexte(a10h(5)).replace("T10:00", "T20:00"), duree_min: 120 }, etapes: [{ titre: "Ballons", duree_min: 30 }], reponse: "" });
    const [etape] = await q<{ id: string }>("SELECT id FROM evenements WHERE proposition = $1 AND NOT echeance", [plan]);
    const retrait = await proposerPuisPoser({ genre: "suppression", evenement_id: etape.id, reponse: "" });
    await annulerId(plan);
    await annulerId(retrait);
    const [e] = await q<{ proposition: string | null }>("SELECT proposition FROM evenements WHERE id = $1", [etape.id]);
    expect(e.proposition).toBeNull();
  });

  it("un plan à échéance lointaine ne pose aucune étape sur un rendez-vous", async () => {
    // Échéance dans 40 jours, à 10 h : tout l'après-midi et la soirée de la veille, et le matin, sont pris.
    const echeance = a10h(40);
    const veille = new Date(echeance.getTime() - JOUR);
    await evt("Occupé la veille", new Date(veille.getTime() - 3 * 3_600_000), 15 * 60);
    await evt("Occupé le matin", new Date(echeance.getTime() - 3 * 3_600_000), 3 * 60);
    const c = await P.construire(u, { genre: "plan", echeance: { titre: "Déménagement", debut: muralTexte(echeance), duree_min: 240 }, etapes: [{ titre: "Cartons", duree_min: 120 }], reponse: "" }, new Date());
    if (!c || "impossible" in c) throw new Error("construire");
    const k = c.contenu as import("@/server/propositions").ContenuPlan;
    expect(k.etapes[0].place).toBe(true);
    const gene = await q("SELECT titre FROM evenements WHERE utilisateur = $1 AND debut < $3 AND fin > $2", [u, k.etapes[0].debut, k.etapes[0].fin]);
    expect(gene).toEqual([]);
  });

  it("connexion : les échecs bloquent le compte, une réussite ne compte pas, une adresse géante est tronquée", async () => {
    const { POST } = await import("@/app/api/auth/connexion/route");
    await q("UPDATE utilisateurs SET mdp_hash = $1 WHERE id = $2", [await hacher("bon-mot-de-passe"), u]);
    let n = 0;
    const essai = (email: string, mdp: string) => POST(new NextRequest("https://lumia.test/api/auth/connexion", { method: "POST", headers: { origin: "https://lumia.test", "x-forwarded-host": "lumia.test", "content-type": "application/json", "cf-connecting-ip": `10.0.0.${++n}` }, body: JSON.stringify({ email, mdp }) }));
    for (let i = 0; i < 12; i++) expect((await essai("annuler@essai.test", "bon-mot-de-passe")).status).toBe(200);
    for (let i = 0; i < 10; i++) expect((await essai("annuler@essai.test", "mauvais")).status).toBe(401);
    expect((await essai("annuler@essai.test", "bon-mot-de-passe")).status).toBe(429);
    expect((await essai("x".repeat(100_000) + "@essai.test", "mauvais")).status).toBe(401);
  });

  it("connexion : 30 mauvais mots de passe envoyés en même temps depuis 30 IP, 10 examinés au plus", async () => {
    const { POST } = await import("@/app/api/auth/connexion/route");
    await q("UPDATE utilisateurs SET email = 'rafale@essai.test' WHERE id = $1", [u]);
    const r = await Promise.all(Array.from({ length: 30 }, (_, i) => POST(new NextRequest("https://lumia.test/api/auth/connexion", { method: "POST", headers: { origin: "https://lumia.test", "x-forwarded-host": "lumia.test", "content-type": "application/json", "cf-connecting-ip": `10.2.0.${i}` }, body: JSON.stringify({ email: "rafale@essai.test", mdp: "mauvais" }) }))));
    const statuts = r.map((x) => x.status);
    expect(statuts.filter((x) => x === 401).length).toBeLessThanOrEqual(10);
    expect(statuts.filter((x) => x === 429).length).toBeGreaterThanOrEqual(20);
    await q("UPDATE utilisateurs SET email = 'annuler@essai.test' WHERE id = $1", [u]);
  });

  it("réinitialisation : les autres liens du compte meurent avec le changement", async () => {
    const { POST } = await import("@/app/api/auth/reinitialiser/route");
    await q("INSERT INTO reinitialisations (jeton_hash, utilisateur, expire) VALUES ($1,$3,now() + interval '1 hour'), ($2,$3,now() + interval '1 hour')", [empreinte("lien-a"), empreinte("lien-b"), u]);
    const envoyer = (jeton: string) => POST(new NextRequest("https://lumia.test/api/auth/reinitialiser", { method: "POST", headers: { origin: "https://lumia.test", "x-forwarded-host": "lumia.test", "content-type": "application/json", "cf-connecting-ip": "10.1.0.1" }, body: JSON.stringify({ jeton, mdp: "nouveau-mot-de-passe" }) }));
    expect((await envoyer("lien-a")).status).toBe(200);
    expect((await envoyer("lien-b")).status).toBe(410);
  });
});
