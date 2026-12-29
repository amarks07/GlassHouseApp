import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';

import { revokeSignIn } from '@/ha/auth';
import { useHass } from '@/ha/HomeAssistantProvider';
import { useSettings } from '@/state/settings';
import { personalSnapshot } from '@/people/household';

interface AccountApi {
  /** Sign out of Home Assistant: revokes this device's sign-in and goes back to the sign-in screen. */
  signOut: () => Promise<void>;
}

const AccountContext = createContext<AccountApi | null>(null);

export function useAccount(): AccountApi {
  const a = useContext(AccountContext);
  if (!a) throw new Error('useAccount must be used inside AccountProvider');
  return a;
}

/** Gives up on a request after `ms` so an offline device isn't left waiting. */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Network request timed out')), ms);
    p.then(resolve, reject).finally(() => clearTimeout(t));
  });
}

/**
 * One sign-in: the Home Assistant user is the Haus Marks user. Once this device is connected it
 * shows that person's own look and Home dashboard (src/people/household.ts), kept on the device.
 */
export function AccountProvider({ children }: { children: ReactNode }) {
  const { raw: settings, updateRaw: update } = useSettings();
  const { status, haUser } = useHass();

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

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const signOut = useCallback(async () => {
    const { haUrl, haAuth } = settingsRef.current;
    if (haAuth) await withTimeout(revokeSignIn(haUrl, haAuth), 5000).catch(() => {});
    update({ haUrl: '', haToken: '', haAuth: null, haRemoteUrl: '', onboarded: false, demoMode: false, accountPersonId: null });
  }, [update]);

  const api = useMemo<AccountApi>(() => ({ signOut }), [signOut]);

  return <AccountContext.Provider value={api}>{children}</AccountContext.Provider>;
}
