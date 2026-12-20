/**
 * Signing in with Home Assistant's own login page (OAuth 2 / IndieAuth, the way Home
 * Assistant's own apps do it): no pasted token, and the 30-minute access token refreshes
 * itself with the refresh token, which lasts until it's revoked (sign-out, or removed under the
 * user's profile → Security → Refresh tokens).
 *
 * Home Assistant only sends the user back to a redirect URI that the client_id page lists
 * (<link rel="redirect_uri">). Android uses the `hausmarks://` scheme listed by
 * docs/oauth/client.html; the web build uses its own address, which needs no listing.
 */
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

/** What a device keeps after signing in (settings.haAuth; never leaves the device). */
export interface HaOAuth {
  clientId: string;
  accessToken: string;
  refreshToken: string;
  /** when the access token expires (ms since epoch) */
  expires: number;
}

export const NATIVE_REDIRECT = 'hausmarks://auth-callback';
/** Public page that lists NATIVE_REDIRECT; override with EXPO_PUBLIC_HA_CLIENT_ID (e.g. GitHub Pages). */
export const DEFAULT_CLIENT_ID = 'https://raw.githubusercontent.com/amarks07/GlassHouseApp/main/docs/oauth/client.html';

export function oauthClient(): { clientId: string; redirectUri: string } {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const origin = window.location.origin;
    return { clientId: `${origin}/`, redirectUri: `${origin}/auth-callback` };
  }
  return { clientId: process.env.EXPO_PUBLIC_HA_CLIENT_ID || DEFAULT_CLIENT_ID, redirectUri: NATIVE_REDIRECT };
}

export function authorizeUrl(haUrl: string, o: { clientId: string; redirectUri: string; state: string; codeChallenge?: string }): string {
  const q = new URLSearchParams({ response_type: 'code', client_id: o.clientId, redirect_uri: o.redirectUri, state: o.state });
  if (o.codeChallenge) {
    q.set('code_challenge', o.codeChallenge);
    q.set('code_challenge_method', 'S256');
  }
  return `${haUrl}/auth/authorize?${q.toString()}`;
}

/** The code (or why there's none) from the URL Home Assistant redirected to. */
export function parseRedirect(url: string, state: string): { code: string } | { error: string } {
  const query = url.includes('?') ? url.slice(url.indexOf('?') + 1).split('#')[0] : '';
  const q = new URLSearchParams(query);
  if (q.get('state') !== state) return { error: 'The sign-in answer did not match. Try again.' };
  const code = q.get('code');
  if (code) return { code };
  return { error: q.get('error_description') || q.get('error') || 'Home Assistant did not finish signing in.' };
}

export function base64Url(b64: string): string {
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Bytes to base64 (no Buffer in React Native). */
export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return out;
}

function randomHex(bytes: number): string {
  return Array.from(Crypto.getRandomBytes(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

export class SignInError extends Error {
  /** Home Assistant refused the refresh token: the sign-in was revoked */
  revoked: boolean;
  constructor(message: string, revoked = false) {
    super(message);
    this.revoked = revoked;
  }
}

async function tokenRequest(haUrl: string, body: Record<string, string>): Promise<{ access_token: string; expires_in: number; refresh_token?: string }> {
  let res: Response;
  try {
    res = await fetch(`${haUrl}/auth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body).toString(),
    });
  } catch {
    throw new SignInError(`Couldn't reach ${haUrl.replace(/^https?:\/\//, '')}.`);
  }
  if (res.status === 400 || res.status === 403) throw new SignInError('Home Assistant no longer accepts this sign-in.', true);
  if (!res.ok) throw new SignInError(`Home Assistant answered ${res.status} while signing in.`);
  return res.json();
}

/** Does this server take PKCE (Home Assistant 2025.x and later advertise it)? */
async function supportsPkce(haUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${haUrl}/.well-known/oauth-authorization-server`);
    if (!res.ok) return false;
    const meta = (await res.json()) as { code_challenge_methods_supported?: string[] };
    return !!meta.code_challenge_methods_supported?.includes('S256');
  } catch {
    return false;
  }
}

/**
 * Open Home Assistant's login page, wait for the user to sign in, and trade the code for
 * tokens. Returns null when the user closes the page.
 */
export async function signInWithHomeAssistant(haUrl: string): Promise<HaOAuth | null> {
  const { clientId, redirectUri } = oauthClient();
  const state = randomHex(16);
  let verifier: string | undefined;
  let challenge: string | undefined;
  if (await supportsPkce(haUrl)) {
    verifier = base64Url(bytesToBase64(Crypto.getRandomBytes(32)));
    challenge = base64Url(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }));
  }
  const result = await WebBrowser.openAuthSessionAsync(authorizeUrl(haUrl, { clientId, redirectUri, state, codeChallenge: challenge }), redirectUri);
  if (result.type !== 'success') return null;
  const parsed = parseRedirect(result.url, state);
  if ('error' in parsed) throw new SignInError(parsed.error);
  const t = await tokenRequest(haUrl, {
    grant_type: 'authorization_code',
    code: parsed.code,
    client_id: clientId,
    ...(verifier ? { code_verifier: verifier } : {}),
  });
  if (!t.refresh_token) throw new SignInError('Home Assistant did not keep this device signed in. Try again.');
  return { clientId, accessToken: t.access_token, refreshToken: t.refresh_token, expires: Date.now() + t.expires_in * 1000 };
}

/** A new access token (the refresh token stays the same). */
export async function refreshSignIn(haUrl: string, auth: HaOAuth): Promise<HaOAuth> {
  const t = await tokenRequest(haUrl, { grant_type: 'refresh_token', refresh_token: auth.refreshToken, client_id: auth.clientId });
  return { ...auth, accessToken: t.access_token, expires: Date.now() + t.expires_in * 1000 };
}

/** A working access token: the long-lived one, or a fresh one from the sign-in (refreshed if due). */
export async function accessTokenFor(s: { haUrl: string; haToken: string; haAuth: HaOAuth | null }): Promise<string> {
  if (!s.haAuth) return s.haToken;
  if (s.haAuth.expires - 60_000 > Date.now()) return s.haAuth.accessToken;
  return (await refreshSignIn(s.haUrl, s.haAuth)).accessToken;
}

/** Sign this device out on the Home Assistant side too (best effort). */
export async function revokeSignIn(haUrl: string, auth: HaOAuth): Promise<void> {
  try {
    await fetch(`${haUrl}/auth/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: auth.refreshToken }).toString(),
    });
  } catch {
    // offline: Home Assistant still lists the device under Refresh tokens, where it can be removed
  }
}

/** On the web, the sign-in popup lands back in the app: hand the result to the opener. */
export function completeWebSignIn() {
  if (Platform.OS === 'web') WebBrowser.maybeCompleteAuthSession();
}

/** Random ids for the Haus Marks profile kept in Home Assistant's user data. */
export function newProfileKeys(): { id: string; key: string } {
  return { id: randomHex(16), key: randomHex(32) };
}
