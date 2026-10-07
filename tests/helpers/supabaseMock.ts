/**
 * @file supabaseMock.ts
 * @description Faux client Supabase pour tester les route handlers.
 *
 * Le vrai client dépend de `next/headers`, indisponible hors d'une requête.
 * Ce double enregistre chaque appel du query builder (table, opération,
 * filtres, payload) et renvoie le résultat programmé par le test.
 */

export interface QueryCall {
  table: string;
  op: "select" | "insert" | "update" | "delete";
  payload?: unknown;
  filters: Array<[method: string, column: string, value: unknown]>;
}

export interface SupabaseMockState {
  user: { id: string } | null;
  configured: boolean;
  /** Résultat renvoyé par la prochaine requête (data / error). */
  result: { data: unknown; error: { message: string } | null };
  calls: QueryCall[];
}

export function createSupabaseMockState(): SupabaseMockState {
  return {
    user: { id: "11111111-1111-4111-8111-111111111111" },
    configured: true,
    result: { data: [], error: null },
    calls: [],
  };
}

export function resetSupabaseMockState(state: SupabaseMockState): void {
  Object.assign(state, createSupabaseMockState());
}

export function createSupabaseMock(state: SupabaseMockState) {
  const from = (table: string) => {
    const call: QueryCall = { table, op: "select", filters: [] };
    state.calls.push(call);

    const builder = {
      select: () => builder,
      insert: (payload: unknown) => {
        call.op = "insert";
        call.payload = payload;
        return builder;
      },
      update: (payload: unknown) => {
        call.op = "update";
        call.payload = payload;
        return builder;
      },
      delete: () => {
        call.op = "delete";
        return builder;
      },
      eq: (column: string, value: unknown) => {
        call.filters.push(["eq", column, value]);
        return builder;
      },
      gte: (column: string, value: unknown) => {
        call.filters.push(["gte", column, value]);
        return builder;
      },
      lte: (column: string, value: unknown) => {
        call.filters.push(["lte", column, value]);
        return builder;
      },
      order: () => builder,
      limit: () => builder,
      single: async () => state.result,
      maybeSingle: async () => state.result,
      // Le builder est « thenable » comme celui de supabase-js
      then: (resolve: (value: SupabaseMockState["result"]) => unknown) =>
        Promise.resolve(state.result).then(resolve),
    };
    return builder;
  };

  return {
    isSupabaseConfigured: () => state.configured,
    createClient: async () => ({
      auth: {
        getUser: async () => ({ data: { user: state.user }, error: null }),
      },
      from,
    }),
  };
}
