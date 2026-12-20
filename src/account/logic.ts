/**
 * Pure helpers for Haus Marks accounts (no React, no Supabase client), covered by
 * tests/account.test.mjs.
 */

/** One row of the `ha_homes` table (supabase/migrations). */
export interface HomeRow {
  user_id: string;
  ha_url: string;
  ha_remote_url: string | null;
  /** null when the owner keeps the token on each device only */
  ha_token: string | null;
  /** the owner lets the account keep the token, so new devices connect without it */
  keep_token: boolean;
  updated_at?: string;
}

/** What a device needs to connect, taken from the account. */
export interface HomeLink {
  haUrl: string;
  haRemoteUrl: string;
  /** '' when the account doesn't keep the token: the device asks for it */
  haToken: string;
  keepToken: boolean;
}

export const MIN_PASSWORD = 8;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/** Why the form can't be sent yet, or null when it can. */
export function credentialsProblem(email: string, password: string, creating: boolean): string | null {
  if (!isEmail(email)) return 'Enter your email address.';
  if (!password) return 'Enter your password.';
  if (creating && password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters for your password.`;
  return null;
}

/** Supabase's error messages, said the way the rest of the app talks. */
export function friendlyAuthError(message: string | undefined | null): string {
  const m = (message ?? '').toLowerCase();
  if (!m) return 'Something went wrong. Try again.';
  if (m.includes('invalid login credentials')) return "That email and password don't match an account.";
  if (m.includes('email not confirmed')) return 'Confirm your email first: open the link we sent you, then sign in.';
  if (m.includes('already registered') || m.includes('already exists')) return 'There is already an account with that email. Sign in instead.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many tries. Wait a minute and try again.';
  if (m.includes('token has expired') || m.includes('otp') || m.includes('invalid token')) return "That code didn't work or has expired. Ask for a new one.";
  if (m.includes('password should be') || m.includes('weak')) return `Use a stronger password (at least ${MIN_PASSWORD} characters).`;
  if (m.includes('network') || m.includes('timed out') || m.includes('fetch') || m.includes('failed to')) return "Couldn't reach the sign-in service. Check your internet connection.";
  return message as string;
}

/** Account row → device settings. */
export function linkFromRow(row: HomeRow | null | undefined): HomeLink | null {
  if (!row || !row.ha_url) return null;
  return { haUrl: row.ha_url, haRemoteUrl: row.ha_remote_url ?? '', haToken: row.ha_token ?? '', keepToken: row.keep_token !== false };
}

/** Device settings → account row. The token is only kept when the owner allows it. */
export function rowFromLink(userId: string, link: HomeLink): HomeRow {
  return {
    user_id: userId,
    ha_url: link.haUrl,
    ha_remote_url: link.haRemoteUrl || null,
    ha_token: link.keepToken && link.haToken ? link.haToken : null,
    keep_token: link.keepToken,
  };
}

/** The device settings that follow from the account's home (applied after sign-in). */
export function settingsFromLink(link: HomeLink, device: { haUrl: string; haToken: string }) {
  // a token typed on this device for the same server still works when the account has none
  const token = link.haToken || (device.haUrl === link.haUrl ? device.haToken : '');
  return { haUrl: link.haUrl, haRemoteUrl: link.haRemoteUrl, haToken: token, demoMode: false, onboarded: token !== '' };
}

/** A short fingerprint of what's synced, to skip uploads that change nothing. */
export function linkKey(link: HomeLink): string {
  return JSON.stringify([link.haUrl, link.haRemoteUrl, link.keepToken ? link.haToken : '', link.keepToken]);
}

export type Gate = 'loading' | 'signIn' | 'linkHome' | 'app';

/**
 * Which first screen to show. Accounts are only required once the build has Supabase keys;
 * the demo house never needs one.
 */
export function gate(o: { accountsOn: boolean; authLoading: boolean; signedIn: boolean; settingsLoaded: boolean; onboarded: boolean; demoMode: boolean }): Gate {
  if (!o.settingsLoaded) return 'loading';
  if (o.demoMode && o.onboarded) return 'app';
  if (o.accountsOn) {
    if (o.authLoading) return 'loading';
    if (!o.signedIn) return 'signIn';
  }
  return o.onboarded ? 'app' : 'linkHome';
}
