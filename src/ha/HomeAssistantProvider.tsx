import {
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
import { applyDemoService, createDemoEntities, demoAreas, demoEntityAreas } from './demo';
import { EntityStore, type Area } from './store';

export type HaStatus = 'demo' | 'connecting' | 'connected' | 'error';

interface HaContextValue {
  store: EntityStore;
  status: HaStatus;
  error: string | null;
  haUrl: string;
  token: string;
  callService: (domain: string, service: string, data?: Record<string, unknown>) => Promise<void>;
  /** HLS URL for a camera, or null in demo mode / when unsupported. */
  getCameraStream: (entityId: string) => Promise<string | null>;
  /** Snapshot image URL (uses the camera's rotating access token). */
  cameraSnapshotUrl: (entity: HassEntity | undefined) => string | null;
}

const HaContext = createContext<HaContextValue | null>(null);

function normalizeUrl(url: string) {
  return url.trim().replace(/\/+$/, '');
}

export function HomeAssistantProvider({ children }: { children: ReactNode }) {
  const { settings, loaded } = useSettings();
  const [store] = useState(() => new EntityStore());
  const connRef = useRef<Connection | null>(null);

  const haUrl = normalizeUrl(settings.haUrl);
  const token = settings.haToken.trim();
  const useDemo = settings.demoMode || !haUrl || !token;
  const connKey = `${haUrl}|${token}`;
  // connection state is only written from async callbacks, tagged with the server it belongs to
  const [conn, setConn] = useState<{ key: string; status: HaStatus; error: string | null }>({ key: '', status: 'connecting', error: null });
  const status: HaStatus = useDemo ? 'demo' : conn.key === connKey ? conn.status : 'connecting';
  const error = !useDemo && conn.key === connKey ? conn.error : null;

  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    let unsubEntities: (() => void) | undefined;

    if (useDemo) {
      store.setAll(createDemoEntities());
      store.setAreas(demoAreas, demoEntityAreas);
      return;
    }

    const key = connKey;
    const set = (status: HaStatus, error: string | null = null) => setConn({ key, status, error });
    (async () => {
      try {
        const auth = createLongLivedTokenAuth(haUrl, token);
        const conn = await createConnection({ auth });
        if (cancelled) {
          conn.close();
          return;
        }
        connRef.current = conn;
        unsubEntities = subscribeEntities(conn, (ents) => store.setAll(ents));
        conn.addEventListener('ready', () => set('connected'));
        conn.addEventListener('disconnected', () => set('connecting'));
        set('connected');
        loadAreas(conn, store).catch(() => {});
      } catch (err) {
        if (cancelled) return;
        set(
          'error',
          err === ERR_INVALID_AUTH
            ? 'The access token was rejected. Create a new long-lived token in your Home Assistant profile.'
            : err === ERR_CANNOT_CONNECT
              ? `Can't reach ${haUrl}. Check the address and that this device is on the same network.`
              : String(err),
        );
      }
    })();

    return () => {
      cancelled = true;
      unsubEntities?.();
      connRef.current?.close();
      connRef.current = null;
    };
  }, [loaded, useDemo, haUrl, token, connKey, store]);

  const callService = useCallback(
    async (domain: string, service: string, data: Record<string, unknown> = {}) => {
      if (useDemo || !connRef.current) {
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
    () => ({ store, status, error, haUrl, token, callService, getCameraStream, cameraSnapshotUrl }),
    [store, status, error, haUrl, token, callService, getCameraStream, cameraSnapshotUrl],
  );
  return <HaContext.Provider value={value}>{children}</HaContext.Provider>;
}

async function loadAreas(conn: Connection, store: EntityStore) {
  const [areas, devices, entities] = await Promise.all([
    conn.sendMessagePromise<Area[]>({ type: 'config/area_registry/list' }),
    conn.sendMessagePromise<{ id: string; area_id: string | null }[]>({ type: 'config/device_registry/list' }),
    conn.sendMessagePromise<{ entity_id: string; area_id: string | null; device_id: string | null }[]>({
      type: 'config/entity_registry/list',
    }),
  ]);
  const deviceArea = new Map(devices.map((d) => [d.id, d.area_id]));
  const entityAreas: Record<string, string> = {};
  for (const e of entities) {
    const area = e.area_id ?? (e.device_id ? deviceArea.get(e.device_id) : null);
    if (area) entityAreas[e.entity_id] = area;
  }
  store.setAreas(areas, entityAreas);
}

export function useHass(): HaContextValue {
  const ctx = useContext(HaContext);
  if (!ctx) throw new Error('useHass must be used inside HomeAssistantProvider');
  return ctx;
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

export function useAreas(): { areas: Area[]; entityAreas: Record<string, string> } {
  const { store } = useHass();
  const areas = useSyncExternalStore(store.subscribe, () => store.areas, () => store.areas);
  const entityAreas = useSyncExternalStore(store.subscribe, () => store.entityAreas, () => store.entityAreas);
  return { areas, entityAreas };
}
