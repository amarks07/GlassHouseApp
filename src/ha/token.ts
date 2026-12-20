/**
 * Long-lived access tokens are JWTs: their payload says when they expire (`exp`, seconds).
 * Home Assistant makes them for 10 years by default, but a shorter lifespan can be chosen, and
 * a token can be deleted in Home Assistant at any time. Pure, covered by tests/token.test.js.
 */

function base64UrlDecode(part: string): string {
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
  return globalThis.atob(b64);
}

/** When the token stops working, or null if it doesn't say (not a JWT, or no expiry). */
export function tokenExpiry(token: string): Date | null {
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(base64UrlDecode(parts[1])) as { exp?: unknown };
    return typeof payload.exp === 'number' ? new Date(payload.exp * 1000) : null;
  } catch {
    return null;
  }
}

/** Whole days until the token expires (negative once it has), or null if unknown. */
export function tokenDaysLeft(token: string, now: Date): number | null {
  const exp = tokenExpiry(token);
  return exp ? Math.floor((exp.getTime() - now.getTime()) / 86_400_000) : null;
}

/** Start warning this many days ahead. */
export const TOKEN_WARN_DAYS = 14;

/** A line for Settings, e.g. "Expires 3 March 2027 (in 12 days)". */
export function tokenExpiryText(token: string, now: Date): string | null {
  const exp = tokenExpiry(token);
  const days = tokenDaysLeft(token, now);
  if (!exp || days === null) return null;
  const date = exp.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  if (days < 0) return `Expired ${date}`;
  if (days === 0) return `Expires today (${date})`;
  return `Expires ${date} (in ${days} day${days === 1 ? '' : 's'})`;
}
