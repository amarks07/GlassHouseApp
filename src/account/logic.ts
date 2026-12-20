/**
 * Pure helpers for Haus Marks profiles (no React, no Supabase client), covered by
 * tests/account.test.js.
 */

/**
 * The home's keys live in a Home Assistant text helper (input_text, shown as a password), so every
 * Home Assistant user in the home can read them and opens the same saved home. Only an
 * administrator can make the helper; the first one to sign in does it.
 */
export const HOME_HELPER_NAME = 'Haus Marks home';
export const HOME_HELPER_ID = 'input_text.haus_marks_home';
/** Supabase Edge Function that makes the profile's login (supabase/functions/ha-profile). */
export const PROFILE_FUNCTION = 'ha-profile';

/** The home's way into its saved settings. Made once, kept in the Haus Marks home helper. */
export interface ProfileKeys {
  /** 32 hex characters: names the profile */
  id: string;
  /** 64 hex characters: the profile's password */
  key: string;
}

export function readProfileKeys(value: unknown): ProfileKeys | null {
  if (!value || typeof value !== 'object') return null;
  const { id, key } = value as Record<string, unknown>;
  if (typeof id !== 'string' || typeof key !== 'string') return null;
  if (!/^[0-9a-f]{32}$/.test(id) || !/^[0-9a-f]{64}$/.test(key)) return null;
  return { id, key };
}

/** The helper's value: `id:key`. */
export function encodeHomeKeys(k: ProfileKeys): string {
  return `${k.id}:${k.key}`;
}

/** The home's keys from Home Assistant's states (the helper, or one renamed but still named so). */
export function findHomeKeys(states: { entity_id: string; state: string; attributes?: Record<string, unknown> }[]): ProfileKeys | null {
  const helpers = states
    .filter((e) => e.entity_id === HOME_HELPER_ID || (e.entity_id.startsWith('input_text.') && e.attributes?.friendly_name === HOME_HELPER_NAME))
    .sort((a, b) => (a.entity_id === HOME_HELPER_ID ? -1 : b.entity_id === HOME_HELPER_ID ? 1 : a.entity_id.localeCompare(b.entity_id)));
  for (const h of helpers) {
    const [id, key] = h.state.split(':');
    const keys = readProfileKeys({ id, key });
    if (keys) return keys;
  }
  return null;
}

/** shown until an administrator has opened the app once */
export const NEEDS_ADMIN = 'An administrator of this Home Assistant needs to sign in to Haus Marks once to share the home. Until then, settings stay on this device.';

/** The profile's sign-in name (never emailed: .invalid is a reserved domain). */
export function profileEmail(id: string): string {
  return `${id}@ha-users.invalid`;
}

/** Supabase's error messages, said the way the rest of the app talks. */
export function friendlyAuthError(message: string | undefined | null): string {
  const m = (message ?? '').toLowerCase();
  if (!m) return 'Something went wrong. Try again.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many tries. Wait a minute and try again.';
  if (m.includes('invalid login credentials')) return "Your saved settings couldn't be opened. Sign out and in again.";
  if (m.includes('function') || m.includes('edge')) return "The settings service isn't set up yet. Your settings stay on this device for now.";
  if (m.includes('network') || m.includes('timed out') || m.includes('fetch') || m.includes('failed to')) return "Couldn't reach the settings service. Check your internet connection.";
  return message as string;
}

export type Gate = 'loading' | 'signIn' | 'app';

/** Which first screen to show: sign in with Home Assistant, or the app. */
export function gate(o: { settingsLoaded: boolean; onboarded: boolean }): Gate {
  if (!o.settingsLoaded) return 'loading';
  return o.onboarded ? 'app' : 'signIn';
}
