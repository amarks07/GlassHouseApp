/**
 * Pure helpers for Haus Marks profiles (no React, no Supabase client), covered by
 * tests/account.test.js.
 */

/** Key in Home Assistant's per-user storage (`frontend/get_user_data`) holding the profile keys. */
export const PROFILE_DATA_KEY = 'haus_marks_profile';
/** Supabase Edge Function that makes the profile's login (supabase/functions/ha-profile). */
export const PROFILE_FUNCTION = 'ha-profile';

/**
 * A Home Assistant user's way into their Haus Marks profile. Made once, stored in that user's
 * Home Assistant user data, so any device signed in as them can open the same profile.
 */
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
