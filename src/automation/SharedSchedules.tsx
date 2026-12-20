import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';

import { useHass } from '@/ha/HomeAssistantProvider';
import { useSettings } from '@/state/settings';
import { AUTOMATION_PREFIX, automationId, scheduleFromAutomation, toAutomation, type Schedule } from './schedules';

interface Loaded {
  /** automation config id → its schedule (null: one of ours that isn't a schedule) */
  configs: Record<string, Schedule | null>;
  /** fingerprint of each automation when its config was read */
  seen: Record<string, string>;
}

interface SharedSchedulesValue {
  /** every schedule in this Home Assistant, from any device; null until the first read */
  list: Schedule[] | null;
  /** automation config id → its entity id, to turn an automation back on */
  entityOf: Record<string, string>;
  error: string | null;
  /** record a change this device just saved, before Home Assistant reports it */
  put: (s: Schedule) => void;
  drop: (id: string) => void;
}

const Ctx = createContext<SharedSchedulesValue>({ list: null, entityOf: {}, error: null, put: () => {}, drop: () => {} });

export const useSharedSchedules = () => useContext(Ctx);

/**
 * Keeps the schedules stored in Home Assistant (one automation each) in step on every device:
 * when an automation made by Haus Marks appears, changes or goes away — from this phone, the
 * wall tablet or anyone else's app — its config is read again. A copy is kept in settings so
 * the list still shows while offline. Needs an administrator token to read automations.
 */
export function SharedSchedulesProvider({ children }: { children: ReactNode }) {
  const { store, status, apiGet, apiSend } = useHass();
  const { settings, update } = useSettings();
  const live = status === 'connected';

  // "config id|state|last updated" for each of our automations, so only those changes wake us
  const fingerprint = useSyncExternalStore(store.subscribe, () => automationFingerprint(store.getAll()), () => '');
  const automations = useMemo(() => parseFingerprint(fingerprint), [fingerprint]);

  const [loaded, setLoaded] = useState<Loaded>({ configs: {}, seen: {} });
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    const stale = automations.filter((a) => loaded.seen[a.configId] !== a.stamp);
    const gone = Object.keys(loaded.seen).filter((id) => !automations.some((a) => a.configId === id));
    if (!stale.length && !gone.length) {
      if (!ready) Promise.resolve().then(() => !cancelled && setReady(true));
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      const read = await Promise.all(
        stale.map(async (a) => {
          try {
            return { a, config: await apiGet(`/api/config/automation/config/${a.configId}`), ok: true };
          } catch (e) {
            return { a, config: null, ok: false, e };
          }
        }),
      );
      if (cancelled) return;
      const failed = read.find((r) => !r.ok);
      setError(failed ? 'Home Assistant needs an administrator token to show schedules made on other devices.' : null);
      setLoaded((prev) => {
        const configs = { ...prev.configs };
        const seen = { ...prev.seen };
        for (const id of gone) {
          delete configs[id];
          delete seen[id];
        }
        for (const r of read) {
          if (!r.ok) continue;
          configs[r.a.configId] = scheduleFromAutomation(r.config, r.a.state);
          seen[r.a.configId] = r.a.stamp;
        }
        return { configs, seen };
      });
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [live, automations, loaded, ready, apiGet]);

  // the automation's on/off state can change without its config changing
  const stateOf = useMemo(() => Object.fromEntries(automations.map((a) => [a.configId, a.state])), [automations]);
  const entityOf = useMemo(() => Object.fromEntries(automations.map((a) => [a.configId, a.entityId])), [automations]);
  const list = useMemo(() => {
    if (!live || !ready || error) return null;
    return Object.entries(loaded.configs)
      .filter((e): e is [string, Schedule] => !!e[1])
      .map(([id, s]) => (stateOf[id] === 'off' ? { ...s, enabled: false } : s));
  }, [live, ready, error, loaded.configs, stateOf]);

  // first time on a Home Assistant: schedules this device kept from before they were shared go
  // up to it once (re-saving them stores the schedule inside each automation)
  const migrated = settings.schedulesShared;
  useEffect(() => {
    if (!list || migrated || error) return;
    const local = (settings.schedules ?? []).filter((s) => !list.some((r) => r.id === s.id));
    (async () => {
      for (const s of local) await apiSend('POST', `/api/config/automation/config/${automationId(s)}`, toAutomation(s)).catch(() => {});
      update({ schedulesShared: true });
    })();
  }, [list, migrated, error, settings.schedules, apiSend, update]);

  // keep the offline copy in step
  const cacheKey = list ? JSON.stringify(list) : null;
  useEffect(() => {
    if (!cacheKey || !migrated || cacheKey === JSON.stringify(settings.schedules ?? [])) return;
    update({ schedules: JSON.parse(cacheKey) as Schedule[] });
  }, [cacheKey, migrated, settings.schedules, update]);

  const put = useCallback((s: Schedule) => setLoaded((prev) => ({ ...prev, configs: { ...prev.configs, [`${AUTOMATION_PREFIX}${s.id}`]: s } })), []);
  const drop = useCallback(
    (id: string) =>
      setLoaded((prev) => {
        const configs = { ...prev.configs };
        delete configs[`${AUTOMATION_PREFIX}${id}`];
        return { ...prev, configs };
      }),
    [],
  );

  const value = useMemo(() => ({ list, entityOf, error, put, drop }), [list, entityOf, error, put, drop]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

interface AutomationRef {
  configId: string;
  entityId: string;
  state: string;
  stamp: string;
}

function automationFingerprint(all: Record<string, { entity_id: string; state: string; last_updated: string; attributes: Record<string, unknown> }>): string {
  const out: string[] = [];
  for (const id in all) {
    if (!id.startsWith('automation.')) continue;
    const e = all[id];
    const cid = e.attributes.id;
    if (typeof cid === 'string' && cid.startsWith(AUTOMATION_PREFIX)) out.push(`${cid}\t${id}\t${e.state}\t${String(e.attributes.friendly_name ?? '')}`);
  }
  return out.sort().join('\n');
}

function parseFingerprint(f: string): AutomationRef[] {
  if (!f) return [];
  return f.split('\n').map((line) => {
    const [configId, entityId, state, name] = line.split('\t');
    // the alias carries the time and action, so a change made elsewhere shows up as a new name
    return { configId, entityId, state, stamp: name };
  });
}
