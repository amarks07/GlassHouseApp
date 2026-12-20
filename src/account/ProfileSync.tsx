import { useEffect, useRef, useState } from 'react';
import { AppState, Dimensions } from 'react-native';

import { useDashboards, type Stored } from '@/state/dashboards';
import { deviceDefaults, useSettings, type Settings } from '@/state/settings';
import { useAccount } from './AccountProvider';
import { mergeDashboards, mergeShared } from '@/people/household';
import { deviceKind, fromProfile, LOCAL_KEYS, profileKey, toProfile, type ProfileSettings } from './profile';
import { supabase } from './supabase';

interface ProfileRow {
  user_id: string;
  settings: ProfileSettings | null;
  dashboards: Stored | null;
  updated_at: string;
}

/** which dashboard is open is up to each device */
const dashKey = (s: Stored) => s.dashboards;

const kindNow = () => {
  const { width, height } = Dimensions.get('screen');
  return deviceKind(Math.min(width, height));
};

type Bag = Record<string, unknown>;

/**
 * What to save when someone else in the home may have saved in the meantime: what's saved now,
 * with this device's changes since it last read the home on top (setting by setting, person by
 * person, dashboard by dashboard). Pure.
 */
export function mergeHome(
  base: { settings: ProfileSettings | null; dashboards: Stored | null },
  local: { settings: ProfileSettings; dashboards: Stored },
  remote: { settings: ProfileSettings | null; dashboards: Stored | null },
): { settings: ProfileSettings; dashboards: Stored } {
  if (!remote.settings && !remote.dashboards) return local;
  const bag = (k: keyof ProfileSettings) =>
    mergeShared((base.settings?.[k] ?? {}) as Bag, local.settings[k], (remote.settings?.[k] ?? {}) as Bag);
  const dashboards = remote.dashboards
    ? {
        ...local.dashboards,
        dashboards: mergeDashboards(base.dashboards?.dashboards ?? [], local.dashboards.dashboards, remote.dashboards.dashboards),
      }
    : local.dashboards;
  if (!dashboards.dashboards.some((d) => d.id === dashboards.activeId) && dashboards.dashboards.length) dashboards.activeId = dashboards.dashboards[0].id;
  return { settings: { shared: bag('shared'), phone: bag('phone'), hub: bag('hub') }, dashboards };
}

/** Dashboards from the home, keeping the one open on this device. */
function keepOpen(next: Stored, current: Stored): Stored {
  return next.dashboards.some((d) => d.id === current.activeId) ? { ...next, activeId: current.activeId } : next;
}

/**
 * Keeps the home's settings and dashboards in its Supabase row, shared by everyone in the home:
 * read after sign-in (and when the app comes back to the front), saved a moment after any
 * change (merged with what others saved meanwhile), and cleared from the device on sign-out.
 * Renders nothing.
 */
export function ProfileSync() {
  const account = useAccount();
  const { raw: settings, updateRaw: update, loaded } = useSettings();
  const dash = useDashboards();
  const userId = account.userId;
  // profile read for this user; uploads wait until then so nothing overwrites it
  const [pulledFor, setPulledFor] = useState<string | null>(null);
  // same, readable at once (a sign-out clears it before the next render)
  const pulledRef = useRef<string | null>(null);
  const remote = useRef<{ settings: ProfileSettings | null; dashboards: Stored | null; updatedAt: string | null; key: string | null }>({
    settings: null,
    dashboards: null,
    updatedAt: null,
    key: null,
  });
  const latest = useRef({ settings, stored: dash.stored });
  useEffect(() => {
    latest.current = { settings, stored: dash.stored };
  }, [settings, dash.stored]);
  const ready = loaded && dash.loaded;
  const { replaceStored } = dash;

  // read the profile: after sign-in, and each time the app returns to the front
  const [pullTick, setPullTick] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && setPullTick((n) => n + 1));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    const client = supabase;
    if (!client || !userId || !ready) return;
    let alive = true;
    client
      .from('profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle<ProfileRow>()
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) {
          // offline: keep what's here; it uploads once the profile can be read
          return;
        }
        if (data && data.updated_at !== remote.current.updatedAt) {
          const kind = kindNow();
          const cur = latest.current.settings;
          if (data.settings) update(fromProfile(data.settings, kind, cur));
          if (data.dashboards) replaceStored(keepOpen(data.dashboards, latest.current.stored));
          remote.current = {
            settings: data.settings,
            dashboards: data.dashboards,
            updatedAt: data.updated_at,
            key: profileKey(data.settings ?? toProfile(cur, kind, null), dashKey(data.dashboards ?? latest.current.stored)),
          };
        }
        pulledRef.current = userId;
        setPulledFor(userId);
      });
    return () => {
      alive = false;
    };
  }, [userId, ready, pullTick, update, replaceStored]);

  // save a moment after anything changes
  const flush = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    const client = supabase;
    if (!client || !userId || pulledFor !== userId || pulledRef.current !== userId || !ready) return;
    const kind = kindNow();
    const next = toProfile(settings, kind, remote.current.settings);
    const key = profileKey(next, dashKey(dash.stored));
    const save = async () => {
      if (key === remote.current.key) return;
      // someone else in the home may have saved since this device last read it
      const fresh = await client.from('profiles').select('*').eq('user_id', userId).maybeSingle<ProfileRow>();
      if (fresh.error) return;
      const merged = mergeHome(remote.current, { settings: next, dashboards: dash.stored }, { settings: fresh.data?.settings ?? null, dashboards: fresh.data?.dashboards ?? null });
      const { data, error } = await client
        .from('profiles')
        .upsert({ user_id: userId, settings: merged.settings, dashboards: merged.dashboards }, { onConflict: 'user_id' })
        .select('updated_at')
        .single<{ updated_at: string }>();
      if (error || !data) return;
      const mergedKey = profileKey(merged.settings, dashKey(merged.dashboards));
      remote.current = { settings: merged.settings, dashboards: merged.dashboards, updatedAt: data.updated_at, key: mergedKey };
      // take in what others changed
      if (mergedKey !== key) {
        update(fromProfile(merged.settings, kind, latest.current.settings));
        replaceStored(keepOpen(merged.dashboards, latest.current.stored));
      }
    };
    flush.current = save;
    const t = setTimeout(() => save().catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [userId, pulledFor, ready, settings, dash.stored, update, replaceStored]);

  // signing out saves once more, then this device goes back to a clean start for the next person
  const { onBeforeSignOut } = account;
  useEffect(() => onBeforeSignOut(() => flush.current()), [onBeforeSignOut]);
  const prevUser = useRef(userId);
  useEffect(() => {
    const signedOut = prevUser.current !== null && userId === null;
    prevUser.current = userId;
    if (!signedOut) return;
    remote.current = { settings: null, dashboards: null, updatedAt: null, key: null };
    pulledRef.current = null;
    // everything the profile held goes back to this device's defaults; the sign-in stays
    // (signing out of Home Assistant clears that itself)
    const defaults = deviceDefaults() as unknown as Record<string, unknown>;
    update(Object.fromEntries(Object.entries(defaults).filter(([k]) => !(LOCAL_KEYS as readonly string[]).includes(k))) as Partial<Settings>);
    replaceStored(null);
  }, [userId, update, replaceStored]);

  return null;
}
