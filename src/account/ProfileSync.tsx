import { useEffect, useRef, useState } from 'react';
import { AppState, Dimensions } from 'react-native';

import { useDashboards, type Stored } from '@/state/dashboards';
import { deviceDefaults, useSettings, type Settings } from '@/state/settings';
import { useAccount } from './AccountProvider';
import { deviceKind, fromProfile, LOCAL_KEYS, profileKey, toProfile, type ProfileSettings } from './profile';
import { supabase } from './supabase';

interface ProfileRow {
  user_id: string;
  settings: ProfileSettings | null;
  dashboards: Stored | null;
  updated_at: string;
}

const kindNow = () => {
  const { width, height } = Dimensions.get('screen');
  return deviceKind(Math.min(width, height));
};

/**
 * Keeps the signed-in user's settings and dashboards in their Supabase profile:
 * read after sign-in (and when the app comes back to the front), saved a moment after any
 * change, and cleared from the device on sign-out (or when another Home Assistant user's
 * profile opens). Renders nothing.
 */
export function ProfileSync() {
  const account = useAccount();
  const { settings, update, loaded } = useSettings();
  const dash = useDashboards();
  const userId = account.userId;
  // profile read for this user; uploads wait until then so nothing overwrites it
  const [pulledFor, setPulledFor] = useState<string | null>(null);
  // same, readable at once (a sign-out clears it before the next render)
  const pulledRef = useRef<string | null>(null);
  const remote = useRef<{ settings: ProfileSettings | null; updatedAt: string | null; key: string | null }>({ settings: null, updatedAt: null, key: null });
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
          if (data.dashboards) replaceStored(data.dashboards);
          remote.current = { settings: data.settings, updatedAt: data.updated_at, key: profileKey(data.settings ?? toProfile(cur, kind, null), data.dashboards ?? latest.current.stored) };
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
    const next = toProfile(settings, kindNow(), remote.current.settings);
    const key = profileKey(next, dash.stored);
    const save = async () => {
      if (key === remote.current.key) return;
      const { data, error } = await client
        .from('profiles')
        .upsert({ user_id: userId, settings: next, dashboards: dash.stored }, { onConflict: 'user_id' })
        .select('updated_at')
        .single<{ updated_at: string }>();
      if (!error && data) remote.current = { settings: next, updatedAt: data.updated_at, key };
    };
    flush.current = save;
    const t = setTimeout(() => save().catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [userId, pulledFor, ready, settings, dash.stored]);

  // signing out saves once more, then this device goes back to a clean start for the next person
  const { onBeforeSignOut } = account;
  useEffect(() => onBeforeSignOut(() => flush.current()), [onBeforeSignOut]);
  const prevUser = useRef(userId);
  useEffect(() => {
    const signedOut = prevUser.current !== null && userId === null;
    prevUser.current = userId;
    if (!signedOut) return;
    remote.current = { settings: null, updatedAt: null, key: null };
    pulledRef.current = null;
    // everything the profile held goes back to this device's defaults; the sign-in stays
    // (signing out of Home Assistant clears that itself)
    const defaults = deviceDefaults() as unknown as Record<string, unknown>;
    update(Object.fromEntries(Object.entries(defaults).filter(([k]) => !(LOCAL_KEYS as readonly string[]).includes(k))) as Partial<Settings>);
    replaceStored(null);
  }, [userId, update, replaceStored]);

  return null;
}
