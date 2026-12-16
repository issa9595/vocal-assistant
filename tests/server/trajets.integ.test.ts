/** Trajets et rappel « partez maintenant » : le calcul (service de cartes simulé), la bonne minute, une seule fois. Vraie base. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const envois: { endpoint: string; corps: { title: string; body: string } }[] = [];
vi.mock("web-push", () => ({ default: { setVapidDetails: () => {}, sendNotification: async (a: { endpoint: string }, c: string) => { envois.push({ endpoint: a.endpoint, corps: JSON.parse(c) }); } } }));

const actif = process.env.LUMIA_TEST_DB === "1" && !!process.env.DATABASE_URL;

describe.skipIf(!actif)("trajets", async () => {
  process.env.VAPID_PUBLIC_KEY = "x"; process.env.VAPID_PRIVATE_KEY = "y"; process.env.ORS_API_KEY = "cle-essai";
  // Le service de cartes : toute adresse est trouvée, tout trajet dure 18 min (1080 s), sauf « Nulle part ».
  const cartes = async (url: string) => {
    const u = String(url);
    if (u.includes("/pelias/")) return new Response(JSON.stringify({ features: u.includes("Nulle") ? [] : [{ geometry: { coordinates: [-1.55, 47.21] }, properties: { label: "Nantes" } }] }));
    return new Response(JSON.stringify({ routes: [{ summary: { duration: 1080 } }] }));
  };
  vi.stubGlobal("fetch", cartes);
  const { q } = await import("@/server/db");
  const { abonner, envoyerRappels } = await import("@/server/push");
  const { calculerTrajets, envoyerDeparts } = await import("@/server/trajets");
  const membre = async () => (await q<{ id: string }>("INSERT INTO utilisateurs (email, prenom, mdp_hash, domicile, domicile_lat, domicile_lon) VALUES ($1,'Trajet','x','chez moi',47.2,-1.5) RETURNING id", [`trajet-${Date.now()}-${Math.random()}@essai.test`]))[0].id;
  const moment = async (u: string, titre: string, dansMin: number, lieu: string | null) =>
    (await q<{ id: string }>("INSERT INTO evenements (utilisateur, titre, debut, fin, lieu) VALUES ($1,$2, now() + make_interval(secs => $3), now() + make_interval(secs => $3 + 1800), $4) RETURNING id", [u, titre, dansMin * 60, lieu]))[0].id;
  beforeEach(() => { envois.length = 0; });

  it("calcule le trajet des moments qui ont un lieu ; une adresse introuvable n'est pas retentée", async () => {
    const u = await membre();
    const a = await moment(u, "Dentiste", 120, "12 rue Crébillon"), b = await moment(u, "Perdu", 120, "Nulle part"), c = await moment(u, "Sans lieu", 120, null);
    await calculerTrajets(u);
    const t = await q<{ id: string; trajet_min: number | null; tente: boolean }>("SELECT id, trajet_min, trajet_calcule IS NOT NULL AS tente FROM evenements WHERE id = ANY($1::uuid[])", [[a, b, c]]);
    const par = Object.fromEntries(t.map((x) => [x.id, x]));
    expect(par[a]).toMatchObject({ trajet_min: 18, tente: true });
    expect(par[b]).toMatchObject({ trajet_min: null, tente: true });
    expect(par[c]).toMatchObject({ trajet_min: null, tente: false });
  });

  it("départ dépassé de plus de 10 min : le rappel « Dans 15 min » part quand même (#20)", async () => {
    const u = await membre();
    await abonner(u, { endpoint: `https://push.essai/${u}/tard`, keys: { p256dh: "p".repeat(80), auth: "a".repeat(20) } });
    // 40 min de trajet, moment dans 14 min 30 : le départ était il y a 30 min.
    await q("INSERT INTO evenements (utilisateur, titre, debut, fin, lieu, trajet_min, trajet_calcule) VALUES ($1,'Dentiste', now() + interval '14 minutes 30 seconds', now() + interval '1 hour', 'loin', 40, now())", [u]);
    await envoyerDeparts(); await envoyerRappels();
    expect(envois.filter((e) => e.endpoint.includes(u)).map((e) => e.corps.title)).toEqual(["Dans 15 min"]);
  });

  it("clé refusée ou service fermé : rien n'est marqué, le calcul reprendra (#21)", async () => {
    const u = await membre();
    const id = await moment(u, "Plus tard", 120, "Quelque part");
    for (const statut of [401, 403, 410]) {
      vi.stubGlobal("fetch", async () => new Response("{}", { status: statut }));
      await calculerTrajets(u);
      const [e] = await q<{ tente: boolean }>("SELECT trajet_calcule IS NOT NULL AS tente FROM evenements WHERE id = $1", [id]);
      expect(e.tente).toBe(false);
    }
    vi.stubGlobal("fetch", cartes);
  });

  it("« partez maintenant » à début moins trajet moins 5 min, une seule fois, et pas de rappel « dans 15 min » en plus", async () => {
    const u = await membre();
    await abonner(u, { endpoint: `https://push.essai/${u}`, keys: { p256dh: "p".repeat(80), auth: "a".repeat(20) } });
    // 18 min de trajet + 5 de marge = partir 23 min avant : un moment dans 22,5 min est à l'heure de partir.
    await moment(u, "Kiné", 22.5, "3 place Royale");
    await moment(u, "Trop tôt", 40, "3 place Royale");
    await calculerTrajets(u);
    await envoyerDeparts(); await envoyerDeparts();
    const miens = envois.filter((e) => e.endpoint.includes(u));
    expect(miens.map((e) => e.corps.title + " | " + e.corps.body)).toEqual([expect.stringMatching(/^Partez maintenant \| Kiné à .* : 18 min de trajet\.$/)]);
    // Le moment avec trajet arrive à 15 min : pas de second rappel.
    await q("UPDATE evenements SET debut = now() + interval '14 minutes 30 seconds' WHERE utilisateur = $1 AND titre = 'Kiné'", [u]);
    envois.length = 0; await envoyerRappels();
    expect(envois.filter((e) => e.endpoint.includes(u)).length).toBe(0);
  });
});
