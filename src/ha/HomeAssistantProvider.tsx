import {
  Auth,
  createConnection,
  createLongLivedTokenAuth,
  ERR_CANNOT_CONNECT,
  ERR_INVALID_AUTH,
  subscribeEntities,
  type Connection,
  type HassEntity,
} from 'home-assistant-js-websocket';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import { useSettings } from '@/state/settings';
import type { HaOAuth } from './auth';
import { addressCandidates, explainProbe, probeHa } from './diagnose';
import { applyDemoService, createDemoEntities, demoAreas, demoEntityAreas } from './demo';
import { EntityStore, type Area } from './store';

/**
 * demo         – sample house, no server
 * unconfigured – no address/token saved yet
 * connecting   – opening (or re-opening) the websocket
 * connected    – live
 * error        – couldn't connect; retries automatically
 */
/** The Home Assistant user an access token belongs to (websocket `auth/current_user`). */
export interface HaUser {
  id: string;
  name: string;
  isOwner: boolean;
  isAdmin: boolean;
}

/** "Owner", "Administrator" or "User", for showing next to the name. */
export function haUserRole(u: Pick<HaUser, 'isOwner' | 'isAdmin'>): string {
  return u.isOwner ? 'Owner' : u.isAdmin ? 'Administrator' : 'User';
}

async function fetchHaUser(c: Connection): Promise<HaUser | null> {
  try {
    const u = await c.sendMessagePromise<{ id: string; name: string; is_owner: boolean; is_admin: boolean }>({ type: 'auth/current_user' });
    return { id: u.id, name: u.name, isOwner: !!u.is_owner, isAdmin: !!u.is_admin };
  } catch {
    return null;
  }
}

export type HaStatus = 'demo' | 'unconfigured' | 'connecting' | 'connected' | 'error';

interface HaContextValue {
  store: EntityStore;
  status: HaStatus;
  error: string | null;
  haUrl: string;
  token: string;
  /** Home Assistant refused the access token (expired, deleted or wrong): ask for a new one */
  tokenRejected: boolean;
  /** who the access token belongs to (null until connected, or if Home Assistant won't say) */
  haUser: HaUser | null;
  /** retry the connection now */
  reconnect: () => void;
  callService: (domain: string, service: string, data?: Record<string, unknown>) => Promise<void>;
  /** raw websocket command (throws in demo mode / when not connected) */
  sendMessage: <T = unknown>(msg: Record<string, unknown>) => Promise<T>;
  /** subscribe to a websocket feed; returns an unsubscribe function (no-op in demo mode) */
  subscribeMessage: <T = unknown>(onMessage: (msg: T) => void, msg: Record<string, unknown>) => Promise<() => void>;
  /** authenticated GET against the REST API, e.g. "/api/calendars" */
  apiGet: <T = unknown>(path: string) => Promise<T>;
  /** authenticated POST / DELETE against the REST API (throws in demo mode) */
  apiSend: <T = unknown>(method: 'POST' | 'DELETE', path: string, body?: unknown) => Promise<T>;
  /** HLS URL for a camera, or null in demo mode / when unsupported. */
  getCameraStream: (entityId: string) => Promise<string | null>;
  /** Snapshot image URL (uses the camera's rotating access token). */
  cameraSnapshotUrl: (entity: HassEntity | undefined) => string | null;
}

const HaContext = createContext<HaContextValue | null>(null);

const RETRY_MS = 15_000;
const HEARTBEAT_MS = 30_000;
const HEARTBEAT_TIMEOUT_MS = 10_000;

/**
 * Turn what someone typed ("192.168.1.50", "homeassistant.local:8123",
 * "https://my.duckdns.org") into a base URL. Bare hosts get http:// and,
 * if no port was given, Home Assistant's default 8123.
 */
export function normalizeHaAddress(input: string): string {
  let s = input.trim().replace(/\/+$/, '');
  if (!s) return '';
  const hasScheme = /^https?:\/\//i.test(s);
  if (!hasScheme) s = `http://${s}`;
  const m = s.match(/^(https?):\/\/([^/:?#]+)(:\d+)?(.*)$/i);
  if (!m) return s;
  const [, scheme, host, port, rest] = m;
  const addPort = !port && !hasScheme;
  return `${scheme.toLowerCase()}://${host}${port ?? (addPort ? ':8123' : '')}${rest}`;
}

export function describeError(err: unknown, url: string): string {
  if (err === ERR_INVALID_AUTH) return 'Home Assistant rejected the access token. Create a new long-lived token and try again.';
  if (err === ERR_CANNOT_CONNECT)
    return `Couldn't reach ${url}. Check the address, and that this device is on the same network as Home Assistant.`;
  return `Connection failed (${String(err)}).`;
}

/** describeError, but when nothing connected, probe over plain HTTP to say why. */
export async function diagnoseError(err: unknown, url: string): Promise<string> {
  if (err !== ERR_CANNOT_CONNECT) return describeError(err, url);
  try {
    return explainProbe(url, await probeHa(url));
  } catch {
    return describeError(err, url);
  }
}

/**
 * Find Home Assistant for what someone typed: a bare host tries port 8123, then port 80.
 * Returns the address that worked (to save), or the most useful error.
 */
/** Who signs in: a long-lived token, or a Home Assistant sign-in (refreshes itself). */
export type HaCredential = string | HaOAuth;

export function makeAuth(url: string, cred: HaCredential, save?: (a: HaOAuth) => void): Auth {
  if (typeof cred === 'string') return createLongLivedTokenAuth(url, cred);
  return new Auth(
    { hassUrl: url, clientId: cred.clientId, access_token: cred.accessToken, refresh_token: cred.refreshToken, expires: cred.expires, expires_in: 1800 },
    (d) => {
      if (d && save) save({ ...cred, accessToken: d.access_token, expires: d.expires });
    },
  );
}

export async function findConnection(input: string, token: HaCredential): Promise<{ ok: true; url: string; user: HaUser | null } | { ok: false; error: string }> {
  const urls = addressCandidates(input);
  let first: { ok: false; error: string } | null = null;
  for (const url of urls) {
    const res = await testConnection(url, token);
    if (res.ok) return { ok: true, url, user: res.user };
    // Home Assistant answered here but refused the token: that's the error that matters
    if (res.authFailed) return { ok: false, error: res.error };
    first ??= { ok: false, error: res.error };
  }
  return first ?? { ok: false, error: 'Enter the address of your Home Assistant.' };
}

/**
 * Find Home Assistant at what someone typed, before signing in (no token yet): the first
 * candidate address whose /api/ answers like Home Assistant does (401 without a token).
 */
export async function findServer(input: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const urls = addressCandidates(input);
  let first: string | null = null;
  for (const url of urls) {
    const probe = await probeHa(url);
    if (probe.kind === 'status' && (probe.status === 401 || probe.status === 200)) return { ok: true, url };
    first ??= explainProbe(url, probe);
  }
  return { ok: false, error: first ?? 'Enter the address of your Home Assistant.' };
}

/** Try a connection without saving anything. Used by first-run setup. */
export async function testConnection(url: string, token: HaCredential): Promise<{ ok: true; user: HaUser | null } | { ok: false; error: string; authFailed: boolean }> {
  try {
    const conn = await createConnection({ auth: makeAuth(url, token) });
    const user = await fetchHaUser(conn);
    conn.close();
    return { ok: true, user };
  } catch (err) {
    return { ok: false, error: await diagnoseError(err, url), authFailed: err === ERR_INVALID_AUTH };
  }
}

export function HomeAssistantProvider({ children }: { children: ReactNode }) {
  const { settings, loaded, update } = useSettings();
  const [store] = useState(() => new EntityStore());
  const authRef = useRef<Auth | null>(null);
  // the latest sign-in, read when connecting (its access token changes every 30 minutes)
  const oauthRef = useRef(settings.haAuth);
  useEffect(() => {
    oauthRef.current = settings.haAuth;
  }, [settings.haAuth]);
  const connRef = useRef<Connection | null>(null);
  const [attempt, setAttempt] = useState(0);

  const haUrl = normalizeHaAddress(settings.haUrl);
  const oauth = settings.haAuth;
  // the current access token: the long-lived one, or the sign-in's (kept fresh by Auth)
  const token = oauth ? oauth.accessToken : settings.haToken.trim();
  // what identifies the sign-in (not the access token, which refreshes)
  const credKey = oauth ? `oauth:${oauth.refreshToken}` : settings.haToken.trim();
  const configured = !!haUrl && !!credKey;
  const useDemo = settings.demoMode;
  const connKey = `${haUrl}|${credKey}|${attempt}`;
  // connection state is only written from async callbacks, tagged with the attempt it belongs to
  const [haUserState, setHaUser] = useState<{ key: string; user: HaUser | null }>({ key: '', user: null });
  const haUser = !useDemo && haUserState.key === `${haUrl}|${credKey}` ? haUserState.user : null;
  const [conn, setConn] = useState<{ key: string; status: HaStatus; error: string | null; authFailed?: boolean }>({
    key: '',
    status: 'connecting',
    error: null,
  });
  const status: HaStatus = useDemo ? 'demo' : !configured ? 'unconfigured' : conn.key === connKey ? conn.status : 'connecting';
  const error = !useDemo && conn.key === connKey ? conn.error : null;
  const tokenRejected = status === 'error' && conn.key === connKey && !!conn.authFailed;

  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    let unsubEntities: (() => void) | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;

    if (useDemo) {
      store.setAll(createDemoEntities());
      store.setAreas(demoAreas, demoEntityAreas);
      return;
    }
    if (!configured) {
      store.reset();
      return;
    }

    const key = connKey;
    const set = (s: HaStatus, e: string | null = null, authFailed = false) => {
      if (!cancelled) setConn({ key, status: s, error: e, authFailed });
    };
    (async () => {
      try {
        const auth = makeAuth(haUrl, oauthRef.current ?? credKey, (a) => update({ haAuth: a }));
        authRef.current = auth;
        const c = await createConnection({ auth });
        if (cancelled) {
          c.close();
          return;
        }
        connRef.current = c;
        unsubEntities = subscribeEntities(c, (ents) => store.setAll(ents));
        c.addEventListener('ready', () => set('connected'));
        c.addEventListener('disconnected', () => set('connecting'));
        // the token stopped working while connected (it expired, or was deleted in Home Assistant)
        c.addEventListener('reconnect-error', (_c, e) => {
          if (e === ERR_INVALID_AUTH) set('error', describeError(e, haUrl), true);
        });
        set('connected');
        fetchHaUser(c).then((u) => !cancelled && setHaUser({ key: `${haUrl}|${credKey}`, user: u }));
        loadAreas((m) => c.sendMessagePromise(m as never), store).catch(() => {});
        // A connection that dies quietly (Wi-Fi drops, the device sleeps) never reports closing:
        // ping every 30 s and, if Home Assistant doesn't answer within 10 s, reconnect.
        heartbeat = setInterval(() => {
          if (!c.connected) return;
          let answered = false;
          c.ping().then(() => (answered = true), () => {});
          setTimeout(() => {
            if (answered || cancelled || !c.connected) return;
            set('connecting');
            c.reconnect(true);
          }, HEARTBEAT_TIMEOUT_MS);
        }, HEARTBEAT_MS);
      } catch (err) {
        const authFailed = err === ERR_INVALID_AUTH;
        set('error', describeError(err, haUrl), authFailed);
        diagnoseError(err, haUrl).then((msg) => set('error', msg, authFailed)).catch(() => {});
        // keep trying in the background (a rejected token won't fix itself, so don't hammer it)
        if (err !== ERR_INVALID_AUTH) retry = setTimeout(() => !cancelled && setAttempt((n) => n + 1), RETRY_MS);
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(retry);
      clearInterval(heartbeat);
      unsubEntities?.();
      connRef.current?.close();
      connRef.current = null;
    };
  }, [loaded, useDemo, configured, haUrl, credKey, connKey, store, update]);

  // a different server (not just a retry) starts from an empty, "loading" store
  const serverKey = `${useDemo}|${haUrl}|${credKey}`;
  const lastServer = useRef(serverKey);
  useEffect(() => {
    if (lastServer.current !== serverKey && !useDemo) store.reset();
    lastServer.current = serverKey;
  }, [serverKey, useDemo, store]);

  const reconnect = useCallback(() => setAttempt((n) => n + 1), []);

  const callService = useCallback(
    async (domain: string, service: string, data: Record<string, unknown> = {}) => {
      const ids = ([] as string[]).concat((data.entity_id as string | string[] | undefined) ?? []);
      store.markPending(ids);
      if (useDemo || !connRef.current) {
        // a short fake round-trip so the demo behaves like a real server
        await new Promise((r) => setTimeout(r, 350));
        const { changes, later } = applyDemoService(store.getAll(), domain, service, data);
        store.patch(changes);
        if (later) setTimeout(() => store.patch(later.changes), later.delay);
        return;
      }
      const { entity_id, ...serviceData } = data;
      await connRef.current.sendMessagePromise({
        type: 'call_service',
        domain,
        service,
        service_data: serviceData,
        target: entity_id ? { entity_id } : undefined,
      });
    },
    [useDemo, store],
  );

  const sendMessage = useCallback(<T,>(msg: Record<string, unknown>) => {
    if (useDemo || !connRef.current) return Promise.reject(new Error('Not connected to Home Assistant'));
    return connRef.current.sendMessagePromise<T>(msg as never);
  }, [useDemo]);

  const subscribeMessage = useCallback(
    async <T,>(onMessage: (msg: T) => void, msg: Record<string, unknown>) => {
      const c = connRef.current;
      if (useDemo || !c) return () => {};
      const unsub = await c.subscribeMessage<T>(onMessage, msg as never);
      return () => {
        unsub().catch(() => {});
      };
    },
    // re-created when the connection changes so subscribers resubscribe
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [useDemo, conn.key, conn.status],
  );

  // a usable access token for REST calls (a signed-in device refreshes it when due)
  const bearer = useCallback(async () => {
    const a = authRef.current;
    if (oauthRef.current && a?.expired) await a.refreshAccessToken();
    return oauthRef.current && a ? a.accessToken : token;
  }, [token]);

  const apiGet = useCallback(
    async <T,>(path: string): Promise<T> => {
      if (useDemo || !haUrl) throw new Error('Not connected to Home Assistant');
      const res = await fetch(`${haUrl}${path}`, { headers: { Authorization: `Bearer ${await bearer()}` } });
      if (!res.ok) throw new Error(`Home Assistant answered ${res.status}`);
      return (await res.json()) as T;
    },
    [useDemo, haUrl, bearer],
  );

  const apiSend = useCallback(
    async <T,>(method: 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> => {
      if (useDemo || !haUrl) throw new Error('Not connected to Home Assistant');
      const res = await fetch(`${haUrl}${path}`, {
        method,
        headers: { Authorization: `Bearer ${await bearer()}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (res.status === 401 || res.status === 403) throw new Error('Home Assistant needs an administrator for this.');
      if (!res.ok) throw new Error(`Home Assistant answered ${res.status}`);
      const text = await res.text();
      return (text ? JSON.parse(text) : {}) as T;
    },
    [useDemo, haUrl, bearer],
  );

  const getCameraStream = useCallback(
    async (entityId: string) => {
      if (useDemo || !connRef.current) return null;
      try {
        const res = await connRef.current.sendMessagePromise<{ url: string }>({
          type: 'camera/stream',
          entity_id: entityId,
          format: 'hls',
        });
        return res.url.startsWith('http') ? res.url : `${haUrl}${res.url}`;
      } catch {
        return null;
      }
    },
    [useDemo, haUrl],
  );

  const cameraSnapshotUrl = useCallback(
    (entity: HassEntity | undefined) => {
      if (!entity || useDemo) return null;
      const t = entity.attributes.access_token;
      return t ? `${haUrl}/api/camera_proxy/${entity.entity_id}?token=${t}` : null;
    },
    [useDemo, haUrl],
  );

  const value = useMemo(
    () => ({ store, status, error, tokenRejected, haUrl, token, haUser, reconnect, callService, sendMessage, subscribeMessage, apiGet, apiSend, getCameraStream, cameraSnapshotUrl }),
    [store, status, error, tokenRejected, haUrl, token, haUser, reconnect, callService, sendMessage, subscribeMessage, apiGet, apiSend, getCameraStream, cameraSnapshotUrl],
  );
  return <HaContext.Provider value={value}>{children}</HaContext.Provider>;
}

type Send = <T>(msg: Record<string, unknown>) => Promise<T>;

/** Rooms come from Home Assistant's area, device and entity registries. */
export async function loadAreas(send: Send, store: EntityStore) {
  const [areas, devices, entities] = await Promise.all([
    send<Area[]>({ type: 'config/area_registry/list' }),
    send<{ id: string; area_id: string | null }[]>({ type: 'config/device_registry/list' }),
    send<{ entity_id: string; area_id: string | null; device_id: string | null; entity_category?: string | null; hidden_by?: string | null }[]>({ type: 'config/entity_registry/list' }),
  ]);
  const deviceArea = new Map(devices.map((d) => [d.id, d.area_id]));
  const entityAreas: Record<string, string> = {};
  const entityDevice: Record<string, string> = {};
  const entityOverride: Record<string, true> = {};
  const entityCategory: Record<string, string> = {};
  for (const e of entities) {
    if (e.entity_category) entityCategory[e.entity_id] = e.entity_category;
    else if (e.hidden_by) entityCategory[e.entity_id] = 'hidden';
    const area = e.area_id ?? (e.device_id ? deviceArea.get(e.device_id) : null);
    if (area) entityAreas[e.entity_id] = area;
    if (e.device_id) entityDevice[e.entity_id] = e.device_id;
    if (e.area_id) entityOverride[e.entity_id] = true;
  }
  store.setEntityCategories(entityCategory);
  store.setAreas(areas, entityAreas, entityDevice, entityOverride);
}

export function useHass(): HaContextValue {
  const ctx = useContext(HaContext);
  if (!ctx) throw new Error('useHass must be used inside HomeAssistantProvider');
  return ctx;
}

/** True once entity state has arrived (from the server or the demo house). */
export function useHaReady(): boolean {
  const { store } = useHass();
  return useSyncExternalStore(store.subscribe, store.isLoaded, store.isLoaded);
}

/** True while a service call on this entity is waiting for Home Assistant to report the new state. */
export function useIsPending(id: string | undefined): boolean {
  const { store } = useHass();
  const get = () => store.isPending(id);
  return useSyncExternalStore(store.subscribe, get, get);
}

/** Subscribe to one entity. Re-renders only when that entity changes. */
export function useEntity(id: string | undefined): HassEntity | undefined {
  const { store } = useHass();
  return useSyncExternalStore(store.subscribe, () => store.get(id), () => store.get(id));
}

/** Subscribe to several entities (stable as long as none of them changed). */
export function useEntities(ids: string[]): (HassEntity | undefined)[] {
  const { store } = useHass();
  // subscribe to a string fingerprint so unrelated entity updates don't re-render
  const snapshot = () =>
    ids
      .map((id) => {
        const e = store.get(id);
        return e ? `${e.entity_id}:${e.last_updated}:${e.state}` : '-';
      })
      .join('|');
  const key = useSyncExternalStore(store.subscribe, snapshot, snapshot);
  const idsKey = ids.join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => ids.map((id) => store.get(id)), [key, idsKey, store]);
}

/** Whole entity map — use sparingly (lists, pickers). */
export function useAllEntities() {
  const { store } = useHass();
  return useSyncExternalStore(store.subscribe, store.getAll, store.getAll);
}

export function useAreas(): { areas: Area[]; entityAreas: Record<string, string>; entityCategory: Record<string, string> } {
  const { store } = useHass();
  const areas = useSyncExternalStore(store.subscribe, () => store.areas, () => store.areas);
  const entityAreas = useSyncExternalStore(store.subscribe, () => store.entityAreas, () => store.entityAreas);
  const entityCategory = useSyncExternalStore(store.subscribe, () => store.entityCategory, () => store.entityCategory);
  return { areas, entityAreas, entityCategory };
}
