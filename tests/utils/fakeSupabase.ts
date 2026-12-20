/// <reference types="jest" />
/**
 * A pretend Supabase project for tests of profiles (src/account). Replaces the client module:
 *
 *   jest.mock('@/account/supabase', () => require('../utils/fakeSupabase').supabaseModule);
 *
 * Auth keeps one session in memory; `ha-profile` makes users like the real Edge Function;
 * tables are plain arrays keyed by user_id.
 */
type Row = Record<string, unknown> & { user_id: string };
type Session = { access_token: string; user: { id: string; email: string } };
type AuthListener = (event: string, s: Session | null) => void;

export const sb = {
  users: [] as { id: string; email: string; password: string }[],
  session: null as Session | null,
  tables: {} as Record<string, Row[]>,
  listeners: [] as AuthListener[],
  /** requests fail like a network error (offline) */
  offline: false,
  /** the ha-profile function isn't deployed */
  noFunction: false,
  reset() {
    this.users = [];
    this.session = null;
    this.tables = { profiles: [] };
    this.listeners = [];
    this.offline = false;
    this.noFunction = false;
  },
  setSession(s: Session | null) {
    this.session = s;
    this.listeners.forEach((l) => l(s ? 'SIGNED_IN' : 'SIGNED_OUT', s));
  },
};

const netErr = () => ({ message: 'TypeError: Failed to fetch' });

function query(table: string) {
  let filter: [string, unknown] | null = null;
  let op: 'select' | 'upsert' | 'delete' = 'select';
  let payload: Row | null = null;
  const run = async (): Promise<{ data: unknown; error: unknown }> => {
    if (sb.offline) return { data: null, error: netErr() };
    const rows = (sb.tables[table] ??= []);
    if (op === 'upsert' && payload) {
      const i = rows.findIndex((r) => r.user_id === payload!.user_id);
      const row = { ...(i >= 0 ? rows[i] : {}), ...payload, updated_at: new Date(Date.now() + rows.length).toISOString() } as Row;
      if (i >= 0) rows[i] = row;
      else rows.push(row);
      return { data: row, error: null };
    }
    const hits = rows.filter((r) => !filter || r[filter[0]] === filter[1]);
    if (op === 'delete') {
      sb.tables[table] = rows.filter((r) => !hits.includes(r));
      return { data: null, error: null };
    }
    return { data: hits, error: null };
  };
  const q = {
    select: () => q,
    eq: (k: string, v: unknown) => {
      filter = [k, v];
      return q;
    },
    upsert: (row: Row) => {
      op = 'upsert';
      payload = row;
      return q;
    },
    delete: () => {
      op = 'delete';
      return q;
    },
    maybeSingle: async () => {
      const r = await run();
      return { data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data, error: r.error };
    },
    single: async () => {
      const r = await run();
      return { data: Array.isArray(r.data) ? r.data[0] : r.data, error: r.error };
    },
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => run().then(res, rej),
  };
  return q;
}

const auth = {
  getSession: async () => ({ data: { session: sb.session } }),
  onAuthStateChange: (cb: AuthListener) => {
    sb.listeners.push(cb);
    return { data: { subscription: { unsubscribe: () => (sb.listeners = sb.listeners.filter((l) => l !== cb)) } } };
  },
  signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
    if (sb.offline) return { error: netErr() };
    const u = sb.users.find((x) => x.email === email && x.password === password);
    if (!u) return { error: { message: 'Invalid login credentials' } };
    sb.setSession({ access_token: 't', user: { id: u.id, email: u.email } });
    return { error: null };
  },
  signOut: async () => {
    sb.setSession(null);
    return { error: null };
  },
  startAutoRefresh: () => {},
  stopAutoRefresh: () => {},
};

const functions = {
  invoke: async (name: string, { body }: { body: { id: string; key: string } }) => {
    if (sb.offline) return { data: null, error: netErr() };
    if (sb.noFunction || name !== 'ha-profile') return { data: null, error: { message: 'Edge Function returned a non-2xx status code' } };
    const email = `${body.id}@ha-users.invalid`;
    if (!sb.users.some((u) => u.email === email)) sb.users.push({ id: `user-${sb.users.length + 1}`, email, password: body.key });
    return { data: { ok: true }, error: null };
  },
};

export const supabaseModule = {
  accountsEnabled: true,
  supabase: { auth, functions, from: (t: string) => query(t) },
};

sb.reset();
