/**
 * Phone presence without Home Assistant's own app: Haus Marks on each phone keeps a
 * home / away entity in Home Assistant up to date from an OS geofence around home.
 * The entity is an input_select (options "home" / "not_home") so everything that reads
 * people — "is anyone home" — reads it like a person. Pure; tested in tests/presence.test.mjs.
 */

export const PHONE_PREFIX = 'input_select.glass_house_phone_';
export const HOME = 'home';
export const AWAY = 'not_home';

export const isGlassHousePhone = (entityId: string) => entityId.startsWith(PHONE_PREFIX);

/** The helper's name as Home Assistant needs it to make input_select.glass_house_phone_<name>. */
export function helperName(owner: string): string {
  const clean = owner.trim().replace(/['’]s$/i, '') || 'My';
  return `Glass House phone ${clean}`; // old name kept: it makes the entity id
}

/** What people see: "Adam's phone". */
export function displayName(owner: string): string {
  const clean = owner.trim().replace(/['’]s$/i, '');
  return clean ? `${clean}'s phone` : 'My phone';
}

/**
 * Which addresses to try, in order. Leaving: the phone is off your Wi-Fi by now, so the
 * away-from-home address first. Arriving: it may already be on Wi-Fi, so home first.
 */
export function urlsFor(event: 'arrive' | 'leave' | 'check', localUrl: string, remoteUrl: string): string[] {
  const local = localUrl.trim().replace(/\/+$/, '');
  const remote = remoteUrl.trim().replace(/\/+$/, '');
  const list = event === 'leave' ? [remote, local] : [local, remote];
  return [...new Set(list.filter(Boolean))];
}

/** Metres between two points (haversine). */
export function distanceM(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** The OS needs at least ~100 m to be reliable; GPS indoors wanders, so stay generous. */
export const clampRadius = (r: number) => Math.max(100, Math.min(1000, Math.round(r || 150)));

/** A remote address must be https (it crosses the internet with your token). */
export function remoteProblem(url: string): string | null {
  const u = url.trim();
  if (!u) return null;
  if (!/^https:\/\//i.test(u)) return 'Use your https:// address (for example https://yourname.duckdns.org).';
  if (/^https:\/\/(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u)) return 'That’s a home-network address. Use the address that works away from home.';
  return null;
}

/** An address that works away from home: https to a public name (not a home-network IP or .local). */
export function worksAway(url: string): boolean {
  const m = url.trim().match(/^https:\/\/([^/:?#]+)/i);
  if (!m) return false;
  const host = m[1].toLowerCase();
  return !/^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) && !host.endsWith('.local') && host !== 'localhost' && host.includes('.');
}
