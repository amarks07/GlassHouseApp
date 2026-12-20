import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useSettings } from '@/state/settings';
import { friendlyAuthError, linkFromRow, linkKey, normalizeEmail, rowFromLink, settingsFromLink, type HomeLink, type HomeRow } from './logic';
import { accountsEnabled, supabase } from './supabase';

type Result = { ok: true } | { ok: false; error: string };

interface AccountApi {
  /** false when the build has no Supabase keys: no sign-in, the app works as before */
  enabled: boolean;
  /** waiting for the saved session */
  loading: boolean;
  email: string | null;
  userId: string | null;
  /** the account's home is being read or saved */
  syncing: boolean;
  /** the last sync problem (e.g. offline), shown in Settings → Account */
  syncError: string | null;
  signIn: (email: string, password: string) => Promise<Result>;
  /** needsConfirm: the project asks new users to confirm their email first */
  signUp: (email: string, password: string) => Promise<Result & { needsConfirm?: boolean }>;
  /** emails a one-time sign-in code (for a forgotten password) */
  sendCode: (email: string) => Promise<Result>;
  verifyCode: (email: string, code: string) => Promise<Result>;
  setPassword: (password: string) => Promise<Result>;
  signOut: () => Promise<void>;
  /** log this device out of Home Assistant and forget the server in the account; back to setup */
  disconnectHome: () => Promise<void>;
  setKeepToken: (keep: boolean) => void;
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
function withTimeout<T>(p: PromiseLike<T>, ms = 12000): Promise<T> {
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

const fail = (e: { message?: string } | null | undefined): Result => ({ ok: false, error: friendlyAuthError(e?.message) });

/**
 * Supabase sign-in, and the user's Home Assistant link kept with their account (table
 * ha_homes). After sign-in the account's link is applied to this device; when this device
 * connects to Home Assistant (onboarding or Settings), the link is saved to the account.
 */
export function AccountProvider({ children }: { children: ReactNode }) {
  const { settings, update, loaded } = useSettings();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(accountsEnabled);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  // the account's home has been read for this user (uploads wait until then)
  const [pulledFor, setPulledFor] = useState<string | null>(null);
  const lastSynced = useRef<string | null>(null);
  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  // After sign-in: bring the account's home onto this device, or (first sign-in on an
  // install that's already connected) save this device's connection to the account.
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    if (!supabase || !userId || !loaded) return;
    let alive = true;
    (async () => {
      setSyncing(true);
      const { data, error } = await withTimeout(supabase.from('ha_homes').select('*').eq('user_id', userId).maybeSingle<HomeRow>()).catch(
        (e: Error) => ({ data: null, error: e }),
      );
      setSyncing(false);
      if (!alive) return;
      if (error) {
        setSyncError(friendlyAuthError(error.message));
        // offline: keep using what this device has, if it's this user's
        if (settingsRef.current.accountUserId === userId) setPulledFor(userId);
        return;
      }
      setSyncError(null);
      const s = settingsRef.current;
      const link = linkFromRow(data);
      if (link) {
        const next = { ...settingsFromLink(link, s), accountUserId: userId, accountKeepToken: link.keepToken };
        lastSynced.current = linkKey({ ...link, haToken: next.haToken || link.haToken });
        update(s.demoMode && s.onboarded ? { accountUserId: userId, accountKeepToken: link.keepToken } : next);
      } else {
        // nothing saved yet: a device that was connected before accounts existed (or before
        // this sign-in) keeps its connection, which the upload effect below saves
        const mine = s.accountUserId === null || s.accountUserId === userId;
        update(mine ? { accountUserId: userId } : { accountUserId: userId, haToken: '', onboarded: s.demoMode && s.onboarded });
      }
      setPulledFor(userId);
    })();
    return () => {
      alive = false;
    };
  }, [userId, loaded, update]);

  // Save this device's connection to the account whenever it changes.
  const link: HomeLink = useMemo(
    () => ({ haUrl: settings.haUrl, haRemoteUrl: settings.haRemoteUrl, haToken: settings.haToken, keepToken: settings.accountKeepToken }),
    [settings.haUrl, settings.haRemoteUrl, settings.haToken, settings.accountKeepToken],
  );
  const connected = settings.onboarded && !settings.demoMode && settings.haUrl !== '' && settings.haToken !== '';
  useEffect(() => {
    const client = supabase;
    if (!client || !userId || pulledFor !== userId || !connected) return;
    const k = linkKey(link);
    if (k === lastSynced.current) return;
    const t = setTimeout(async () => {
      setSyncing(true);
      const { error } = await withTimeout(client.from('ha_homes').upsert(rowFromLink(userId, link), { onConflict: 'user_id' })).catch((e: Error) => ({ error: e }));
      setSyncing(false);
      if (error) setSyncError(friendlyAuthError(error.message));
      else {
        setSyncError(null);
        lastSynced.current = k;
      }
    }, 600);
    return () => clearTimeout(t);
  }, [userId, pulledFor, connected, link]);

  const signIn = useCallback(async (email: string, password: string): Promise<Result> => {
    if (!supabase) return { ok: true };
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: normalizeEmail(email), password });
      return error ? fail(error) : { ok: true };
    } catch (e) {
      return fail(e as Error);
    }
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    if (!supabase) return { ok: true as const };
    try {
      const { data, error } = await supabase.auth.signUp({ email: normalizeEmail(email), password });
      if (error) return fail(error);
      // with "Confirm email" on, Supabase returns no session until the link is opened
      return { ok: true as const, needsConfirm: !data.session };
    } catch (e) {
      return fail(e as Error);
    }
  }, []);

  const sendCode = useCallback(async (email: string): Promise<Result> => {
    if (!supabase) return { ok: true };
    try {
      const { error } = await supabase.auth.signInWithOtp({ email: normalizeEmail(email), options: { shouldCreateUser: false } });
      return error ? fail(error) : { ok: true };
    } catch (e) {
      return fail(e as Error);
    }
  }, []);

  const verifyCode = useCallback(async (email: string, code: string): Promise<Result> => {
    if (!supabase) return { ok: true };
    try {
      const { error } = await supabase.auth.verifyOtp({ email: normalizeEmail(email), token: code.trim(), type: 'email' });
      return error ? fail(error) : { ok: true };
    } catch (e) {
      return fail(e as Error);
    }
  }, []);

  const setPassword = useCallback(async (password: string): Promise<Result> => {
    if (!supabase) return { ok: true };
    try {
      const { error } = await supabase.auth.updateUser({ password });
      return error ? fail(error) : { ok: true };
    } catch (e) {
      return fail(e as Error);
    }
  }, []);

  const beforeSignOut = useRef(new Set<() => Promise<void>>());
  const onBeforeSignOut = useCallback((fn: () => Promise<void>) => {
    beforeSignOut.current.add(fn);
    return () => {
      beforeSignOut.current.delete(fn);
    };
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    // last chance to save anything not uploaded yet (gives up after a few seconds offline)
    await Promise.all([...beforeSignOut.current].map((fn) => withTimeout(fn(), 5000).catch(() => {})));
    // this device stops reaching the home; the address stays filled in for next time
    lastSynced.current = null;
    setPulledFor(null);
    update({ haToken: '', onboarded: false, demoMode: false, accountUserId: null });
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // offline: the local session is cleared anyway
    }
  }, [update]);

  const disconnectHome = useCallback(async () => {
    lastSynced.current = null;
    update({ haUrl: '', haToken: '', haRemoteUrl: '', onboarded: false, demoMode: false });
    if (!supabase || !userId) return;
    try {
      const { error } = await withTimeout(supabase.from('ha_homes').delete().eq('user_id', userId));
      setSyncError(error ? friendlyAuthError(error.message) : null);
    } catch (e) {
      setSyncError(friendlyAuthError((e as Error).message));
    }
  }, [update, userId]);

  const setKeepToken = useCallback((keep: boolean) => update({ accountKeepToken: keep }), [update]);

  const api = useMemo<AccountApi>(
    () => ({
      enabled: accountsEnabled,
      loading,
      email: session?.user.email ?? null,
      userId,
      syncing,
      syncError,
      signIn,
      signUp,
      sendCode,
      verifyCode,
      setPassword,
      signOut,
      disconnectHome,
      setKeepToken,
      onBeforeSignOut,
    }),
    [loading, session, userId, syncing, syncError, signIn, signUp, sendCode, verifyCode, setPassword, signOut, disconnectHome, setKeepToken, onBeforeSignOut],
  );

  return <AccountContext.Provider value={api}>{children}</AccountContext.Provider>;
}
