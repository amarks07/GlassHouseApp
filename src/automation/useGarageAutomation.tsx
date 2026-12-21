import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import { useHass } from '@/ha/HomeAssistantProvider';
import { defaultGaragePrefs, GARAGE_AUTOMATION_PREFIX, GARAGE_HOME_ID, garageAutomation, isLegacyGarageId, mergeGaragePrefs, normalizePrefs, prefsFromAutomation, type GarageAutoPrefs } from './garageAuto';

interface GarageValue {
  /** the home's garage setup, as Home Assistant has it (or as just changed here) */
  prefs: GarageAutoPrefs;
  /** read from Home Assistant at least once */
  ready: boolean;
  /** couldn't read or save; `retry` tries again */
  error: string | null;
  saving: boolean;
  /** the automation's entity, once Home Assistant has made it */
  entityId: string | null;
  save: (patch: Partial<GarageAutoPrefs>) => void;
  retry: () => void;
  /** read it again (another device may have changed it) */
  reload: () => void;
}

const Ctx = createContext<GarageValue>({
  prefs: defaultGaragePrefs,
  ready: false,
  error: null,
  saving: false,
  entityId: null,
  save: () => {},
  retry: () => {},
  reload: () => {},
});

export const useGarageAutomation = () => useContext(Ctx);

/* The demo house has no server to save to. */
let demoPrefs: GarageAutoPrefs | null = null;
export const resetDemoGarage = () => (demoPrefs = null);

const sigOf = (p: GarageAutoPrefs | null | undefined) => (p ? JSON.stringify(normalizePrefs(p)) : '');
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * The home's one garage automation, shared by everyone: Home Assistant holds it (with its
 * settings inside), every device reads it from there and saves changes straight back. Older
 * per-person automations (one per phone) are folded into it the first time it's seen.
 * Saving and reading automations needs an administrator.
 */
export function GarageAutomationProvider({ children }: { children: ReactNode }) {
  const { store, status, apiGet, apiSend } = useHass();
  const demo = status === 'demo';
  const live = status === 'connected' || demo;

  // "config id \t entity id \t name" for each garage automation, so only those changes wake us
  const fingerprint = useSyncExternalStore(store.subscribe, () => garageFingerprint(store.getAll()), () => '');
  const refs = useMemo(() => (fingerprint ? fingerprint.split('\n').map((l) => l.split('\t')) : []), [fingerprint]);
  const home = refs.find((r) => r[0] === GARAGE_HOME_ID);
  const entityId = home?.[1] ?? null;
  const homeStamp = home ? `${home[1]}|${home[2]}` : '';
  const legacyIds = useMemo(() => refs.filter((r) => isLegacyGarageId(r[0])).map((r) => r[0]), [refs]);

  const [remote, setRemote] = useState<GarageAutoPrefs | null | undefined>(undefined); // undefined: not read yet
  const [draft, setDraft] = useState<GarageAutoPrefs | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<{ sig: string; message: string } | null>(null);
  const [readNonce, setReadNonce] = useState(0);
  const busy = useRef(false);

  // read it when connecting, when Home Assistant reports it changed, or when asked
  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    (async () => {
      if (demo) {
        if (!cancelled) setRemote(demoPrefs);
        return;
      }
      try {
        const config = await apiGet(`/api/config/automation/config/${GARAGE_HOME_ID}`);
        if (cancelled) return;
        setRemote(prefsFromAutomation(config));
        setReadError(null);
      } catch (e) {
        if (cancelled) return;
        const message = errText(e);
        if (/\b404\b/.test(message)) {
          setRemote(null); // not made yet
          setReadError(null);
        } else setReadError(/\b40[13]\b/.test(message) ? 'Home Assistant needs an administrator to show and save the garage automation.' : message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [live, demo, homeStamp, readNonce, apiGet]);

  // one automation per person (from before) → this one, then the old ones go
  const legacyKey = legacyIds.join(',');
  const folded = useRef(new Set<string>());
  useEffect(() => {
    if (!live || demo || remote === undefined || !legacyKey || busy.current) return;
    // each one once: Home Assistant may take a moment to drop the ones already removed
    const ids = legacyKey.split(',').filter((id) => !folded.current.has(id));
    if (!ids.length) return;
    let cancelled = false;
    (async () => {
      busy.current = true;
      try {
        const old = (await Promise.all(ids.map((id) => apiGet(`/api/config/automation/config/${id}`).catch(() => null)))).map(prefsFromAutomation);
        const merged = mergeGaragePrefs(remote, old.filter((p): p is GarageAutoPrefs => !!p));
        await apiSend('POST', `/api/config/automation/config/${GARAGE_HOME_ID}`, garageAutomation(merged, nameFrom(store.getAll())));
        for (const id of ids) {
          folded.current.add(id);
          await apiSend('DELETE', `/api/config/automation/config/${id}`).catch(() => {});
        }
        if (!cancelled) setRemote(merged);
      } catch {
        // left as it was: the old automations keep working until this can be done
      } finally {
        busy.current = false;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [live, demo, remote, legacyKey, apiGet, apiSend, store]);

  // save the latest change; one at a time, and a failed one waits for "Try again"
  const draftSig = sigOf(draft);
  useEffect(() => {
    if (!live || !draft || remote === undefined || busy.current) return;
    if (draftSig === sigOf(remote)) {
      Promise.resolve().then(() => setDraft((d) => (sigOf(d) === draftSig ? null : d)));
      return;
    }
    if (saveError?.sig === draftSig) return;
    (async () => {
      busy.current = true;
      try {
        if (demo) demoPrefs = draft;
        else await apiSend('POST', `/api/config/automation/config/${GARAGE_HOME_ID}`, garageAutomation(draft, nameFrom(store.getAll())));
        setSaveError(null);
        setRemote(draft);
      } catch (e) {
        setSaveError({ sig: draftSig, message: errText(e) });
      } finally {
        busy.current = false;
      }
    })();
  }, [live, demo, draft, draftSig, remote, saveError, apiSend, store]);

  const prefs = draft ?? remote ?? defaultGaragePrefs;
  const save = useCallback(
    (patch: Partial<GarageAutoPrefs>) => setDraft((d) => normalizePrefs({ ...(d ?? remote ?? defaultGaragePrefs), ...patch })),
    [remote],
  );
  const retry = useCallback(() => {
    setSaveError(null);
    setReadError(null);
    setReadNonce((n) => n + 1);
  }, []);
  const reload = useCallback(() => setReadNonce((n) => n + 1), []);

  const error = saveError && saveError.sig === draftSig ? `Couldn't save to Home Assistant: ${saveError.message}` : readError;
  const saving = live && !!draft && draftSig !== sigOf(remote) && !error;
  const value = useMemo(
    () => ({ prefs, ready: remote !== undefined, error, saving, entityId, save, retry, reload }),
    [prefs, remote, error, saving, entityId, save, retry, reload],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

type States = Record<string, { entity_id: string; state: string; attributes: Record<string, unknown> }>;

function garageFingerprint(all: States): string {
  const out: string[] = [];
  for (const id in all) {
    if (!id.startsWith('automation.')) continue;
    const cid = all[id].attributes.id;
    if (typeof cid === 'string' && cid.startsWith(GARAGE_AUTOMATION_PREFIX)) out.push(`${cid}\t${id}\t${String(all[id].attributes.friendly_name ?? '')}`);
  }
  return out.sort().join('\n');
}

/** People's names as Home Assistant shows them, for the automation's title. */
const nameFrom = (all: States) => (id: string) => String(all[id]?.attributes.friendly_name ?? id.split('.')[1] ?? id);
