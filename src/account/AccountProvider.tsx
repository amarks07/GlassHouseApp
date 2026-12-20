import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { newProfileKeys, revokeSignIn } from '@/ha/auth';
import { useHass } from '@/ha/HomeAssistantProvider';
import { useSettings } from '@/state/settings';
import { personalSnapshot } from '@/people/household';
import { encodeHomeKeys, findHomeKeys, friendlyAuthError, HOME_HELPER_NAME, NEEDS_ADMIN, profileEmail, PROFILE_FUNCTION, type ProfileKeys } from './logic';
import { accountsEnabled, supabase } from './supabase';

interface AccountApi {
  /** false when the build has no Supabase keys: settings stay on this device only */
  enabled: boolean;
  /** the Supabase user whose profile holds this Home Assistant user's settings */
  userId: string | null;
  /** the profile is being opened or saved */
  syncing: boolean;
  /** the last problem reaching the profile (e.g. offline), shown in Settings → Home Assistant */
  syncError: string | null;
  setSyncing: (busy: boolean, error?: string | null) => void;
  /**
   * Sign out of Haus Marks, which is signing out of Home Assistant: saves the profile one last
   * time, revokes this device's Home Assistant sign-in, and goes back to the sign-in screen.
   */
  signOut: () => Promise<void>;
  /** run before signing out (e.g. save the profile one last time); returns an unregister */
  onBeforeSignOut: (fn: () => Promise<void>) => () => void;
}

const AccountContext = createContext<AccountApi | null>(null);

export function useAccount(): AccountApi {
  const a = useContext(AccountContext);
  if (!a) throw new Error('useAccount must be used inside AccountProvider');
  return a;
}

/** Gives up on a request after `ms` so an offline device shows a problem instead of spinning. */
export function withTimeout<T>(p: PromiseLike<T>, ms = 12000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Network request timed out')), ms);
    Promise.resolve(p).then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/**
 * One sign-in: the Home Assistant user is the Haus Marks user. Once this device is connected,
 * the home's keys (kept in a Home Assistant helper every user of that Home Assistant can read)
 * open the home's saved settings in Supabase, through the `ha-profile` function. Everyone in the
 * home shares them; each person's own look and Home dashboard are kept per Home Assistant user
 * inside (src/people/household.ts). Nobody makes a separate account.
 */
export function AccountProvider({ children }: { children: ReactNode }) {
  const { raw: settings, updateRaw: update } = useSettings();
  const { status, haUser, sendMessage } = useHass();
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(!accountsEnabled);
  const [sync, setSync] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      setSessionLoaded(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  // connected as a Home Assistant user: this device shows their settings from now on
  const haUserId = status === 'connected' ? (haUser?.id ?? null) : null;
  const haUserName = haUser?.name ?? '';
  useEffect(() => {
    if (!haUserId) return;
    const s = settings;
    const mine = s.people[haUserId];
    if (s.accountPersonId === haUserId && mine?.name === haUserName) return;
    // the first time someone signs in, they keep the look they're looking at
    update({ accountPersonId: haUserId, people: { ...s.people, [haUserId]: { ...(mine ?? personalSnapshot(s)), name: haUserName } } });
  }, [haUserId, haUserName, settings, update]);
  const isAdmin = !!haUser?.isAdmin;
  const sessionEmail = session?.user.email ?? null;
  // opened once per Home Assistant user: a failure waits for the next sign-in or app start
  // instead of retrying in a loop
  const openedFor = useRef<string | null>(null);
  useEffect(() => {
    const client = supabase;
    if (!client || !sessionLoaded || !haUserId || openedFor.current === haUserId) return;
    openedFor.current = haUserId;
    let alive = true;
    const done = (error: string | null) => alive && setSync({ busy: false, error });
    (async () => {
      try {
        const states = await sendMessage<{ entity_id: string; state: string; attributes: Record<string, unknown> }[]>({ type: 'get_states' });
        let keys: ProfileKeys | null = findHomeKeys(states ?? []);
        if (keys && sessionEmail === profileEmail(keys.id)) return done(null);
        if (!keys && !isAdmin) {
          if (sessionEmail) await client.auth.signOut({ scope: 'local' });
          return done(NEEDS_ADMIN);
        }
        if (alive) setSync({ busy: true, error: null });
        if (!keys) {
          keys = newProfileKeys();
          await sendMessage({ type: 'input_text/create', name: HOME_HELPER_NAME, icon: 'mdi:home-heart', min: 0, max: 255, mode: 'password', initial: encodeHomeKeys(keys) });
        }
        // a different home was open on this device
        if (sessionEmail) await client.auth.signOut({ scope: 'local' });
        const made = await withTimeout(client.functions.invoke(PROFILE_FUNCTION, { body: keys }));
        if (made.error) throw made.error;
        const { error } = await withTimeout(client.auth.signInWithPassword({ email: profileEmail(keys.id), password: keys.key }));
        if (error) throw error;
        done(null);
      } catch (e) {
        done(friendlyAuthError((e as Error)?.message));
      }
    })();
    return () => {
      alive = false;
    };
  }, [haUserId, isAdmin, sessionEmail, sessionLoaded, sendMessage]);

  const beforeSignOut = useRef(new Set<() => Promise<void>>());
  const onBeforeSignOut = useCallback((fn: () => Promise<void>) => {
    beforeSignOut.current.add(fn);
    return () => {
      beforeSignOut.current.delete(fn);
    };
  }, []);

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const signOut = useCallback(async () => {
    // last chance to save anything not uploaded yet (gives up after a few seconds offline)
    await Promise.all([...beforeSignOut.current].map((fn) => withTimeout(fn(), 5000).catch(() => {})));
    openedFor.current = null;
    const { haUrl, haAuth } = settingsRef.current;
    if (haAuth) await withTimeout(revokeSignIn(haUrl, haAuth), 5000).catch(() => {});
    update({ haUrl: '', haToken: '', haAuth: null, haRemoteUrl: '', onboarded: false, demoMode: false, accountPersonId: null });
    if (supabase) await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  }, [update]);

  const setSyncing = useCallback((busy: boolean, error: string | null = null) => setSync({ busy, error }), []);

  const api = useMemo<AccountApi>(
    () => ({ enabled: accountsEnabled, userId, syncing: sync.busy, syncError: sync.error, setSyncing, signOut, onBeforeSignOut }),
    [userId, sync, setSyncing, signOut, onBeforeSignOut],
  );

  return <AccountContext.Provider value={api}>{children}</AccountContext.Provider>;
}
