/** Mails : déconnecter efface la boîte et ses extraits ; supprimer le compte efface tout. Vraie base. */
import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";

const actif = process.env.LUMIA_TEST_DB === "1" && !!process.env.DATABASE_URL;

describe.skipIf(!actif)("boîtes mail", async () => {
  process.env.LUMIA_CLE_CONNEXIONS = randomBytes(32).toString("base64");
  const { q } = await import("@/server/db");
  const { chiffrer } = await import("@/server/coffre");
  const { listerBoites, retirerBoite } = await import("@/server/mails");
  const membre = async () => (await q<{ id: string }>("INSERT INTO utilisateurs (email, prenom, mdp_hash) VALUES ($1,'Mail','x') RETURNING id", [`mail-${Date.now()}-${Math.random()}@essai.test`]))[0].id;
  const boite = async (u: string, adresse: string) => {
    const [c] = await q<{ id: string }>("INSERT INTO connexions (utilisateur, adresse, hote, secret_chiffre, accord_le) VALUES ($1,$2,'imap.gmail.com',$3, now()) RETURNING id", [u, adresse, chiffrer("mdp")]);
    await q("INSERT INTO mails (connexion, utilisateur, uid, recu, expediteur, sujet, extrait) VALUES ($1,$2,1,now(),'a@b.fr','Sujet','Texte')", [c.id, u]);
    return c.id;
  };

  it("déconnecter une boîte efface son mot de passe et ses extraits, pas ceux des autres", async () => {
    const u = await membre(), x = await membre();
    const a = await boite(u, "a@gmail.com"); await boite(u, "b@gmail.com");
    expect(await retirerBoite(x, a)).toBe(false);
    expect(await retirerBoite(u, a)).toBe(true);
    expect((await listerBoites(u)).map((b) => b.adresse)).toEqual(["b@gmail.com"]);
    expect((await q("SELECT 1 FROM mails WHERE connexion = $1", [a])).length).toBe(0);
  });

  it("la liste des boîtes ne contient jamais le secret", async () => {
    const u = await membre(); await boite(u, "c@gmail.com");
    expect(Object.keys((await listerBoites(u))[0])).not.toContain("secret_chiffre");
  });

  it("supprimer le compte efface boîtes, extraits et synthèses", async () => {
    const u = await membre(); await boite(u, "d@gmail.com");
    await q("INSERT INTO syntheses (utilisateur, semaine, contenu, nb_mails) VALUES ($1,'2026-11-30','{}',1)", [u]);
    await q("DELETE FROM utilisateurs WHERE id = $1", [u]);
    for (const t of ["connexions", "mails", "syntheses"]) expect((await q(`SELECT 1 FROM ${t} WHERE utilisateur = $1`, [u])).length).toBe(0);
  });
});
