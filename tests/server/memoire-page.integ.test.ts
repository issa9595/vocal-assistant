/** Page « Mémoire » : lister ce que Lumia sait, et oublier une fiche avec ce qui la cite. Vraie base. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const courant = { u: null as null | { id: string; email: string; prenom: string; ia_lue: boolean; accueil_fait: boolean; accord_sante: boolean | null } };
vi.mock("@/server/auth", async (orig) => ({ ...(await orig<object>()), utilisateurCourant: async () => courant.u }));

const actif = process.env.LUMIA_TEST_DB === "1" && !!process.env.DATABASE_URL;

describe.skipIf(!actif)("page Mémoire", async () => {
  const { q } = await import("@/server/db");
  const { GET } = await import("@/app/api/memoire/route");
  const { DELETE } = await import("@/app/api/memoire/[id]/route");
  const req = (m: string) => new NextRequest("https://lumia.test/api/memoire", { method: m, headers: { origin: "https://lumia.test", "x-forwarded-host": "lumia.test" } });
  const nouveau = async () => (await q<{ id: string }>("INSERT INTO utilisateurs (email, prenom, mdp_hash) VALUES ($1,'Essai','x') RETURNING id", [`mem-${Date.now()}-${Math.random()}@essai.test`]))[0].id;
  const fiche = async (u: string, texte: string, sante = false, statut = "active") => {
    const [m] = await q<{ id: string }>("INSERT INTO messages (utilisateur, auteur, texte) VALUES ($1,'moi',$2) RETURNING id", [u, `Au fait, ${texte}`]);
    const [f] = await q<{ id: string }>("INSERT INTO fiches (utilisateur, genre, texte, citation, sante, statut) VALUES ($1,'fait',$2,$2,$3,$4) RETURNING id", [u, texte, sante, statut]);
    await q("INSERT INTO traces (fiche, message) VALUES ($1,$2)", [f.id, m.id]);
    return { fiche: f.id, message: m.id };
  };
  let u = "";
  beforeEach(async () => { u = await nouveau(); courant.u = { id: u, email: "x", prenom: "Essai", ia_lue: true, accueil_fait: true, accord_sante: true }; });

  it("liste les fiches actuelles et la santé en attente, pas les remplacées", async () => {
    await fiche(u, "court le jeudi");
    await fiche(u, "allergique aux noix", true, "attente_accord");
    await q("INSERT INTO fiches (utilisateur, genre, texte, statut) VALUES ($1,'fait','ancienne version','remplacee')", [u]);
    const r = await (await GET(req("GET"), { params: Promise.resolve({}) })).json() as { fiches: { texte: string }[] };
    expect(r.fiches.map((f) => f.texte).sort()).toEqual(["allergique aux noix", "court le jeudi"]);
  });

  it("oublier : la fiche, le message qui la cite, et la conversation d'avant n'est plus relue", async () => {
    const { fiche: f, message } = await fiche(u, "allergique aux cacahuètes", true);
    const r = await DELETE(req("DELETE"), { params: Promise.resolve({ id: f }) });
    expect(r.status).toBe(200);
    expect((await q("SELECT 1 FROM fiches WHERE id = $1", [f])).length).toBe(0);
    expect((await q("SELECT 1 FROM messages WHERE id = $1", [message])).length).toBe(0);
    const [x] = await q<{ coupee: Date | null }>("SELECT memoire_coupee AS coupee FROM utilisateurs WHERE id = $1", [u]);
    expect(x.coupee).not.toBeNull();
    expect((await DELETE(req("DELETE"), { params: Promise.resolve({ id: f }) })).status).toBe(404);
  });

  it("impossible d'oublier la fiche d'une autre personne", async () => {
    const autre = await nouveau();
    const { fiche: f } = await fiche(autre, "secret de l'autre");
    expect((await DELETE(req("DELETE"), { params: Promise.resolve({ id: f }) })).status).toBe(404);
    expect((await q("SELECT 1 FROM fiches WHERE id = $1", [f])).length).toBe(1);
  });
});
