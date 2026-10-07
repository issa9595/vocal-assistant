/**
 * @file memorySupabase.ts
 * @description Faux client Supabase en mémoire, utilisé uniquement quand
 *              l'accès sans compte est actif (voir lib/devAuthBypass.ts).
 *
 * Il ne couvre que ce dont les routes API se servent : les trois tables de
 * l'app et les opérations select / insert / update / delete avec filtres
 * eq / gte / lte, tri et limite. Les données sont perdues au redémarrage du
 * serveur de dev.
 */

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { message: string } | null };

const TABLES = ["calendar_events", "conversations", "messages"] as const;
type TableName = (typeof TABLES)[number];

// Rangé sur globalThis pour survivre au rechargement à chaud des modules.
const globalStore = globalThis as typeof globalThis & {
  __lumiaDevDb?: Record<TableName, Row[]>;
};
const db = (globalStore.__lumiaDevDb ??= {
  calendar_events: [],
  conversations: [],
  messages: [],
});

/** Valeurs que Postgres fournirait par défaut à l'insertion. */
const withDefaults = (table: TableName, row: Row): Row => ({
  ...(table === "calendar_events" ? {} : { id: crypto.randomUUID() }),
  created_at: new Date().toISOString(),
  ...row,
});

function from(table: TableName) {
  let op: "select" | "insert" | "update" | "delete" = "select";
  let payload: Row | Row[] | undefined;
  const filters: Array<(row: Row) => boolean> = [];
  let sort: { column: string; ascending: boolean } | undefined;
  let max: number | undefined;

  const compare = (a: unknown, b: unknown) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);

  const run = (): Row[] => {
    const matches = (row: Row) => filters.every((filter) => filter(row));
    let rows: Row[];

    switch (op) {
      case "insert": {
        rows = (Array.isArray(payload) ? payload : [payload ?? {}]).map((row) =>
          withDefaults(table, row)
        );
        db[table].push(...rows);
        break;
      }
      case "update": {
        rows = db[table].filter(matches);
        rows.forEach((row) => Object.assign(row, payload));
        break;
      }
      case "delete": {
        rows = db[table].filter(matches);
        db[table] = db[table].filter((row) => !matches(row));
        break;
      }
      default:
        rows = db[table].filter(matches);
    }

    if (sort) {
      const { column, ascending } = sort;
      rows = [...rows].sort((a, b) => compare(a[column], b[column]) * (ascending ? 1 : -1));
    }
    return (max === undefined ? rows : rows.slice(0, max)).map((row) => ({ ...row }));
  };

  const builder = {
    select: () => builder,
    insert: (rows: Row | Row[]) => {
      op = "insert";
      payload = rows;
      return builder;
    },
    update: (patch: Row) => {
      op = "update";
      payload = patch;
      return builder;
    },
    delete: () => {
      op = "delete";
      return builder;
    },
    eq: (column: string, value: unknown) => {
      filters.push((row) => row[column] === value);
      return builder;
    },
    gte: (column: string, value: unknown) => {
      filters.push((row) => compare(row[column], value) >= 0);
      return builder;
    },
    lte: (column: string, value: unknown) => {
      filters.push((row) => compare(row[column], value) <= 0);
      return builder;
    },
    order: (column: string, options?: { ascending?: boolean }) => {
      sort = { column, ascending: options?.ascending ?? true };
      return builder;
    },
    limit: (count: number) => {
      max = count;
      return builder;
    },
    maybeSingle: async (): Promise<Result> => ({ data: run()[0] ?? null, error: null }),
    single: async (): Promise<Result> => {
      const rows = run();
      return rows.length === 1
        ? { data: rows[0], error: null }
        : { data: null, error: { message: "Une seule ligne attendue" } };
    },
    then: <T>(resolve: (value: Result) => T) =>
      Promise.resolve<Result>({ data: run(), error: null }).then(resolve),
  };
  return builder;
}

/** Client en mémoire exposant la même surface que celle utilisée par les routes. */
export function createMemorySupabase() {
  return { from };
}

/** Réservé aux tests : vide les tables en mémoire. */
export function resetMemorySupabase(): void {
  TABLES.forEach((table) => {
    db[table] = [];
  });
}
