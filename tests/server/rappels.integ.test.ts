/** Rappels « dans 15 min » : le bon moment, une seule fois, et un appareil disparu est oublié. Vraie base. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const envois: { endpoint: string; corps: { title: string; body: string; url: string } }[] = [];
vi.mock("web-push", () => ({
  default: {
    setVapidDetails: () => {},
    sendNotification: async (abo: { endpoint: string }, corps: string) => {
      if (abo.endpoint.includes("disparu")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
      envois.push({ endpoint: abo.endpoint, corps: JSON.parse(corps) });
    },
  },
}));

const actif = process.env.LUMIA_TEST_DB === "1" && !!process.env.DATABASE_URL;

describe.skipIf(!actif)("rappels sur le téléphone", async () => {
  process.env.VAPID_PUBLIC_KEY = "cle-publique-essai"; process.env.VAPID_PRIVATE_KEY = "cle-privee-essai";
  const { q } = await import("@/server/db");
  const { abonner, envoyerRappels } = await import("@/server/push");
  const membre = async () => (await q<{ id: string }>("INSERT INTO utilisateurs (email, prenom, mdp_hash) VALUES ($1,'Rappel','x') RETURNING id", [`rappel-${Date.now()}-${Math.random()}@essai.test`]))[0].id;
  const moment = async (u: string, titre: string, dansMin: number, fait = false) =>
    (await q<{ id: string }>("INSERT INTO evenements (utilisateur, titre, debut, fin, fait) VALUES ($1,$2, now() + make_interval(secs => $3), now() + make_interval(secs => $3 + 1800), $4) RETURNING id", [u, titre, dansMin * 60, fait]))[0].id;
  const abo = (endpoint: string) => ({ endpoint, keys: { p256dh: "p".repeat(80), auth: "a".repeat(20) } });
  beforeEach(() => { envois.length = 0; });

  it("envoie le rappel du moment qui commence dans 14 à 15 min, une seule fois", async () => {
    const u = await membre();
    await abonner(u, abo(`https://push.essai/${u}/a`));
    await moment(u, "Préparer le dessert", 14.5);
    await moment(u, "Trop tôt", 40);
    await moment(u, "Déjà fait", 14.5, true);
    await envoyerRappels();
    const miens = envois.filter((e) => e.endpoint.includes(u));
    expect(miens.map((e) => e.corps.body)).toEqual([expect.stringMatching(/^Préparer le dessert, à /)]);
    expect(miens[0].corps.title).toBe("Dans 15 min");
    expect(miens[0].corps.url).toMatch(/^\/app\/jour\?d=\d{4}-\d{2}-\d{2}$/);
    await envoyerRappels();
    expect(envois.filter((e) => e.endpoint.includes(u)).length).toBe(1);
  });

  it("personne sans appareil : rien n'est marqué, le rappel partira s'il s'abonne avant l'heure", async () => {
    const u = await membre();
    const id = await moment(u, "Dentiste", 14.5);
    await envoyerRappels();
    const [e] = await q<{ r: Date | null }>("SELECT rappel_envoye AS r FROM evenements WHERE id = $1", [id]);
    expect(e.r).toBeNull();
  });

  it("un appareil disparu (410) est oublié, les autres reçoivent", async () => {
    const u = await membre();
    await abonner(u, abo(`https://push.essai/${u}/disparu`));
    await abonner(u, abo(`https://push.essai/${u}/b`));
    await moment(u, "Course à pied", 14.5);
    await envoyerRappels();
    expect(envois.filter((e) => e.endpoint.includes(u)).length).toBe(1);
    const restants = await q("SELECT endpoint FROM abonnements_push WHERE utilisateur = $1", [u]);
    expect(restants.length).toBe(1);
  });

  it("une minute sautée (redémarrage) ne perd pas le rappel : il part au passage suivant", async () => {
    const u = await membre();
    await abonner(u, abo(`https://push.essai/${u}/r`));
    await moment(u, "Réunion", 10.5);
    await envoyerRappels();
    const miens = envois.filter((e) => e.endpoint.includes(u));
    expect(miens.map((e) => e.corps.title)).toEqual(["Dans 11 min"]);
  });

  it("un moment rappelé puis déplacé (proposition posée) est rappelé de nouveau à sa nouvelle heure", async () => {
    const { poser } = await import("@/server/propositions");
    const u = await membre();
    await abonner(u, abo(`https://push.essai/${u}/d`));
    const id = await moment(u, "Point équipe", 14.5);
    await envoyerRappels();
    // Déplacé à plus tard, puis l'heure arrive de nouveau : le rappel repart.
    const nouveau = { debut: new Date(Date.now() + 3 * 3600_000).toISOString(), fin: new Date(Date.now() + 4 * 3600_000).toISOString() };
    const [p] = await q<{ id: string; genre: "deplacement"; titre: string; contenu: never; statut: string; cree: string }>(
      "INSERT INTO propositions (utilisateur, genre, titre, contenu) VALUES ($1,'deplacement','Point équipe',$2) RETURNING id, genre, titre, contenu, statut, cree",
      [u, JSON.stringify({ evenement_id: id, titre: "Point équipe", ancien: nouveau, nouveau })]);
    await poser(u, p);
    const [e] = await q<{ r: Date | null }>("SELECT rappel_envoye AS r FROM evenements WHERE id = $1", [id]);
    expect(e.r).toBeNull();
    await q("UPDATE evenements SET debut = now() + interval '14 minutes' WHERE id = $1", [id]);
    envois.length = 0; await envoyerRappels();
    expect(envois.filter((x) => x.endpoint.includes(u)).length).toBe(1);
  });

  it("supprimer le compte supprime ses appareils", async () => {
    const u = await membre();
    await abonner(u, abo(`https://push.essai/${u}/c`));
    await q("DELETE FROM utilisateurs WHERE id = $1", [u]);
    expect((await q("SELECT 1 FROM abonnements_push WHERE utilisateur = $1", [u])).length).toBe(0);
  });
});
