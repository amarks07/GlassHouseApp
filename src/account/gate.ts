export type Gate = 'loading' | 'signIn' | 'app';

/** Which first screen to show: sign in with Home Assistant, or the app. Covered by tests/account.test.js. */
export function gate(o: { settingsLoaded: boolean; onboarded: boolean }): Gate {
  if (!o.settingsLoaded) return 'loading';
  return o.onboarded ? 'app' : 'signIn';
}
