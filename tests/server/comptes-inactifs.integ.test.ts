/** Trois ans sans connexion : le compte est supprimé, avec ses invitations jamais servies. Vraie base. */
import { describe, expect, it } from "vitest";

const actif = process.env.LUMIA_TEST_DB === "1" && !!process.env.DATABASE_URL;

describe.skipIf(!actif)("purgerComptesInactifs", async () => {
  const { q } = await import("@/server/db");
  const { purgerComptesInactifs } = await import("@/server/auth");
  const compte = async (vu: string) => (await q<{ id: string }>(`INSERT INTO utilisateurs (email, prenom, mdp_hash, vu) VALUES ($1,'Essai','x', now() - interval '${vu}') RETURNING id`, [`inactif-${Date.now()}-${Math.random()}@essai.test`]))[0].id;

  it("supprime le compte vu il y a plus de 3 ans, garde celui vu récemment", async () => {
    const vieux = await compte("3 years 1 day"), recent = await compte("2 years");
    await q("INSERT INTO invitations (code_hash, expire, invite_par) VALUES ($1, now() + interval '1 day', $2)", [`h-${vieux}`, vieux]);
    expect(await purgerComptesInactifs()).toBeGreaterThanOrEqual(1);
    expect(await q("SELECT 1 FROM utilisateurs WHERE id = $1", [vieux])).toHaveLength(0);
    expect(await q("SELECT 1 FROM invitations WHERE code_hash = $1", [`h-${vieux}`])).toHaveLength(0);
    expect(await q("SELECT 1 FROM utilisateurs WHERE id = $1", [recent])).toHaveLength(1);
  });
});
