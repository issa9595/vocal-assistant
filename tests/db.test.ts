import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
import { q, transaction } from "@/server/db";

const g = globalThis as unknown as { lumiaPool?: unknown; lumiaSchema?: Promise<void> };

/** Un faux client Postgres : il note les requêtes et peut échouer sur l'une d'elles. */
function fauxClient(echoueSur?: string) {
  const c = Object.assign(new EventEmitter(), {
    requetes: [] as string[],
    relache: [] as unknown[],
    async query(t: string) { c.requetes.push(t); if (t === echoueSur) throw new Error(`échec ${t}`); return { rows: [] }; },
    release(e?: unknown) { c.relache.push(e); },
  });
  return c;
}
function brancher(c: ReturnType<typeof fauxClient>) {
  g.lumiaPool = { connect: async () => c };
  g.lumiaSchema = Promise.resolve();
}

afterEach(() => { g.lumiaPool = undefined; g.lumiaSchema = undefined; });

describe("transaction", () => {
  it("une coupure de la base pendant la transaction ne fait pas tomber l'app", async () => {
    const c = fauxClient();
    brancher(c);
    await expect(transaction(async () => { c.emit("error", new Error("terminating connection")); throw new Error("requête perdue"); }))
      .rejects.toThrow("requête perdue");
    expect(c.listenerCount("error")).toBe(0);
  });

  it("si l'annulation échoue, l'erreur d'origine remonte et la connexion est détruite", async () => {
    const c = fauxClient("ROLLBACK");
    brancher(c);
    await expect(transaction(async () => { throw new Error("origine"); })).rejects.toThrow("origine");
    expect(c.relache[0]).toBeInstanceOf(Error);
  });

  it("une transaction réussie rend la connexion au pool", async () => {
    const c = fauxClient();
    brancher(c);
    await expect(transaction(async () => 42)).resolves.toBe(42);
    expect(c.requetes).toEqual(["BEGIN", "COMMIT"]);
    expect(c.relache).toEqual([undefined]);
  });
});

describe("pool", () => {
  it("le pool écoute les erreurs des connexions au repos", async () => {
    const avant = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgres://banc@127.0.0.1:9/banc";
    await q("SELECT 1").catch(() => undefined);
    const p = g.lumiaPool as EventEmitter & { end(): Promise<void> };
    expect(p.listenerCount("error")).toBe(1);
    await p.end();
    process.env.DATABASE_URL = avant;
  });
});
