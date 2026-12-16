/**
 * Accès à la base Postgres de Lumia (conteneur Postgres sur le VPS, réseau Docker privé).
 * Le schéma est appliqué au premier appel : une seule source, `schema.ts`.
 */
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { SCHEMA } from "./schema";

const globalPour = globalThis as unknown as { lumiaPool?: Pool; lumiaSchema?: Promise<void> };

function pool(): Pool {
  if (!globalPour.lumiaPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL absente");
    // Délais : une base gelée ne doit pas empiler des requêtes sans fin (la page attendrait toujours).
    globalPour.lumiaPool = new Pool({ connectionString: url, max: 8, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000, statement_timeout: 15_000, query_timeout: 20_000 });
    // Une connexion au repos coupée par Postgres (redémarrage, mise à jour) ne doit pas faire tomber
    // l'app : le pool la jette et en rouvre une à la requête suivante.
    globalPour.lumiaPool.on("error", (e) => console.error("[db] connexion au repos perdue :", e.message));
  }
  return globalPour.lumiaPool;
}

/**
 * Le schéma, instruction par instruction : en un seul bloc, une seule instruction ratée (un index
 * unique impossible à cause de doublons) défaisait tout le reste et faisait tomber l'app entière.
 * Une instruction ratée est journalisée et l'app continue sur ce qui a pu s'appliquer.
 */
export const instructions = (sql: string) => sql.split(/;\s*\n/).map((x) => x.replace(/^\s*--.*$/gm, "").trim()).filter(Boolean);
async function appliquerSchema(): Promise<void> {
  const c = await pool().connect();
  try {
    for (const i of instructions(SCHEMA)) {
      try { await c.query(i); }
      catch (e) { console.error("[db] schéma : instruction ratée :", (e as Error).message, "|", i.slice(0, 80)); }
    }
  } finally { c.release(); }
}
async function schemaPret(): Promise<void> {
  if (!globalPour.lumiaSchema) {
    globalPour.lumiaSchema = appliquerSchema();
    globalPour.lumiaSchema.catch(() => { globalPour.lumiaSchema = undefined; });
  }
  return globalPour.lumiaSchema;
}

export async function q<T extends QueryResultRow = QueryResultRow>(texte: string, valeurs: unknown[] = []): Promise<T[]> {
  await schemaPret();
  const r = await pool().query<T>(texte, valeurs);
  return r.rows;
}

/** Plusieurs écritures qui doivent réussir ensemble (poser un plan, supprimer un compte). */
export async function transaction<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  await schemaPret();
  const c = await pool().connect();
  // Un client emprunté n'a plus l'écoute du pool : sans la nôtre, une coupure en pleine
  // transaction ferait tomber l'app.
  const surCoupure = (e: Error) => console.error("[db] connexion perdue pendant une transaction :", e.message);
  c.on("error", surCoupure);
  let casse: Error | undefined;
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    // Si l'annulation échoue, la connexion est morte : on garde l'erreur d'origine, et la connexion
    // est détruite (pg-pool le fait aussi de lui-même pour un client coupé).
    await c.query("ROLLBACK").catch((r: Error) => { casse = r; });
    throw e;
  } finally {
    c.off("error", surCoupure);
    c.release(casse);
  }
}
