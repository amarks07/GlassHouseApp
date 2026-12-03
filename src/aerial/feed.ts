/**
 * Apple TV / macOS "Aerial" videos. There is no official API: Apple publishes the catalog as an
 * entries.json inside a small tar bundle on its own CDN (sylvan.apple.com), and that is what the
 * open-source Aerial apps for Mac and Android TV read. Pure — tested in tests/aerial.test.mjs.
 */

/** Newest bundle first; if Apple moves one, the next is tried. */
export const AERIAL_SOURCES = [
  'https://sylvan.apple.com/Aerials/resources-16.tar',
  'https://sylvan.apple.com/Aerials/resources-15.tar',
  'https://sylvan.apple.com/Aerials/resources-13.tar',
  'https://sylvan.apple.com/Aerials/resources.tar',
];

export type AerialQuality = '1080' | '4k';

export interface AerialVideo {
  id: string;
  /** place it was filmed, e.g. "Hawaii" or "Greenland" */
  label: string;
  url: string;
}

/** Read one file out of an (uncompressed, ustar) tar archive. */
export function untarFile(bytes: Uint8Array, wanted: (name: string) => boolean): Uint8Array | null {
  const text = (from: number, len: number) => {
    let s = '';
    for (let i = from; i < from + len && bytes[i] !== 0; i++) s += String.fromCharCode(bytes[i]);
    return s;
  };
  let off = 0;
  while (off + 512 <= bytes.length) {
    const name = text(off, 100);
    if (!name) break; // two empty blocks end the archive
    const prefix = text(off + 345, 155);
    const full = prefix ? `${prefix}/${name}` : name;
    const size = parseInt(text(off + 124, 12).trim() || '0', 8) || 0;
    const type = String.fromCharCode(bytes[off + 156] || 48);
    const start = off + 512;
    if ((type === '0' || type === '\0') && wanted(full)) return bytes.slice(start, start + size);
    off = start + Math.ceil(size / 512) * 512;
  }
  return null;
}

export function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes);
}

/** "Hawaii", "NewYork_Night" → readable place names when Apple gives no label. */
function tidy(s: string): string {
  return s
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

type RawAsset = Record<string, unknown>;

/**
 * Videos from an entries.json. Prefers widely playable H.264 1080p; 4K uses Apple's HEVC SDR
 * files (HDR is skipped — it looks washed out on most tablet screens).
 */
export function parseAerialEntries(json: unknown, quality: AerialQuality = '1080'): AerialVideo[] {
  const root = json as { assets?: RawAsset[] } | RawAsset[] | null;
  const groups = Array.isArray(root) ? root : root?.assets ? [{ assets: root.assets }] : [];
  // the oldest format is a list of groups each holding assets
  const assets: RawAsset[] = Array.isArray(root) ? groups.flatMap((g) => ((g as { assets?: RawAsset[] }).assets ?? [])) : (root?.assets ?? []);
  const keys = quality === '4k' ? ['url-4K-SDR-240FPS', 'url-4K-SDR', 'url-1080-SDR', 'url-1080-H264', 'url'] : ['url-1080-H264', 'url-1080-SDR', 'url', 'url-4K-SDR'];
  const out: AerialVideo[] = [];
  const seen = new Set<string>();
  for (const a of assets) {
    const raw = keys.map((k) => a[k]).find((v): v is string => typeof v === 'string' && /^https?:\/\//.test(v));
    if (!raw) continue;
    // Apple's hosts serve https; other (your own) addresses are left as given
    const url = /^http:\/\/[^/]*apple\.com\//.test(raw) ? raw.replace(/^http:/, 'https:') : raw;
    const id = String(a.id ?? url);
    if (seen.has(id)) continue;
    seen.add(id);
    const label = typeof a.accessibilityLabel === 'string' && a.accessibilityLabel ? a.accessibilityLabel : tidy(String(a.localizedNameKey ?? a.shotID ?? 'Aerial').replace(/^AerialName/, ''));
    out.push({ id, label, url });
  }
  return out;
}

/**
 * Apple's Aerial server presents a certificate from Apple's own certificate authority, which
 * Android doesn't trust ("Trust anchor for certification path not found"). Apple serves the same
 * files over plain http, which is what other Android Aerial apps use; this switches only Apple's
 * Aerial hosts. (The videos are public; nothing personal is sent.)
 */
export function aerialUrlForPlatform(url: string, platform: string): string {
  if (platform !== 'android') return url;
  return url.replace(/^https:\/\/(sylvan\.apple\.com|a1\.phobos\.apple\.com)\//, 'http://$1/');
}

/** Whether the cached catalog is old enough to check Apple again. */
export function needsRefresh(fetchedAt: number | undefined, now: number, everyDays: number): boolean {
  if (fetchedAt === undefined || !Number.isFinite(fetchedAt)) return true;
  return now - fetchedAt >= everyDays * 24 * 3600 * 1000;
}
