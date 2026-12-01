/**
 * Pure helpers for the photo slideshow: reading NAS folder listings (WebDAV or a plain
 * web directory page), Home Assistant media-browser results, walking folders, and the
 * order photos are shown in. No React / network code here so it can be unit-tested.
 */

export const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;

export function isImageName(name: string): boolean {
  return IMAGE_EXT.test(name.split(/[?#]/)[0]);
}

export interface Listing {
  images: string[];
  folders: string[];
}

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();

function resolve(href: string, base: string): string | null {
  try {
    return new URL(decode(href), base).href;
  } catch {
    return null;
  }
}

const samePath = (a: string, b: string) => {
  const strip = (u: string) => {
    try {
      const x = new URL(u);
      return decodeURIComponent(x.origin + x.pathname).replace(/\/+$/, '');
    } catch {
      return u.replace(/\/+$/, '');
    }
  };
  return strip(a) === strip(b);
};

/** Parse a WebDAV PROPFIND (Depth: 1) multistatus body. Namespace prefixes vary by server. */
export function parseWebdavListing(xml: string, baseUrl: string): Listing {
  const images: string[] = [];
  const folders: string[] = [];
  const responses = xml.match(/<(?:[\w-]+:)?response[\s>][\s\S]*?<\/(?:[\w-]+:)?response>/gi) ?? [];
  for (const r of responses) {
    const href = r.match(/<(?:[\w-]+:)?href[^>]*>([^<]+)<\/(?:[\w-]+:)?href>/i)?.[1];
    if (!href) continue;
    const url = resolve(href, baseUrl);
    if (!url || samePath(url, baseUrl)) continue; // the folder itself
    const isCollection = /<(?:[\w-]+:)?collection\s*\/?>/i.test(r);
    const type = r.match(/<(?:[\w-]+:)?getcontenttype[^>]*>([^<]*)</i)?.[1] ?? '';
    const name = decodeURIComponent(new URL(url).pathname.replace(/\/+$/, '').split('/').pop() ?? '');
    if (name.startsWith('.') || name.startsWith('@')) continue; // hidden + Synology @eaDir thumbnails
    if (isCollection) folders.push(url);
    else if (type.startsWith('image/') || isImageName(name)) images.push(url);
  }
  return { images, folders };
}

/** Parse an HTML directory index (nginx/Apache autoindex, a NAS "web station" folder…). */
export function parseHtmlIndex(html: string, baseUrl: string): Listing {
  const images = new Set<string>();
  const folders = new Set<string>();
  const base = new URL(baseUrl);
  for (const m of html.matchAll(/<a\s[^>]*href\s*=\s*["']([^"'#]+)["']/gi)) {
    const raw = decode(m[1]);
    if (raw.startsWith('?') || raw.startsWith('..') || /^(mailto|javascript):/i.test(raw)) continue;
    const url = resolve(raw, baseUrl);
    if (!url) continue;
    const u = new URL(url);
    if (u.origin !== base.origin) continue;
    if (samePath(url, baseUrl)) continue;
    const name = decodeURIComponent(u.pathname.replace(/\/+$/, '').split('/').pop() ?? '');
    if (name.startsWith('.') || name.startsWith('@')) continue;
    if (u.pathname.endsWith('/')) {
      // only go deeper, never up to a parent or sideways
      if (u.pathname.startsWith(base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`)) folders.add(url);
    } else if (isImageName(name)) images.add(url);
  }
  return { images: [...images], folders: [...folders] };
}

/** A node from Home Assistant's `media_source/browse_media`. */
export interface HaMediaNode {
  title: string;
  media_content_id: string;
  media_content_type?: string;
  media_class?: string;
  can_expand?: boolean;
  thumbnail?: string | null;
  children?: HaMediaNode[];
}

export function parseHaBrowse(node: HaMediaNode): Listing {
  const images: string[] = [];
  const folders: string[] = [];
  for (const c of node.children ?? []) {
    const type = c.media_content_type ?? '';
    if (c.media_class === 'image' || type.startsWith('image')) images.push(c.media_content_id);
    else if (c.can_expand) folders.push(c.media_content_id);
  }
  return { images, folders };
}

/** Folders worth offering in the folder picker (anything expandable). */
export function haFolders(node: HaMediaNode): HaMediaNode[] {
  return (node.children ?? []).filter((c) => c.can_expand);
}

/**
 * Walk a folder tree breadth-first, collecting photos. `depth` 0 = only the chosen folder.
 * Stops at `max` photos so a 50,000-photo NAS share doesn't stall the hub.
 */
export async function crawl(
  root: string,
  list: (folder: string) => Promise<Listing>,
  opts: { depth: number; max: number },
): Promise<string[]> {
  const out: string[] = [];
  const seen = new Set<string>();
  let level: string[] = [root];
  for (let d = 0; d <= opts.depth && level.length && out.length < opts.max; d++) {
    const next: string[] = [];
    for (const folder of level) {
      if (seen.has(folder)) continue;
      seen.add(folder);
      let l: Listing;
      try {
        l = await list(folder);
      } catch (e) {
        if (folder === root) throw e; // a broken subfolder shouldn't sink the whole slideshow
        continue;
      }
      for (const img of l.images) {
        if (out.length >= opts.max) break;
        if (!out.includes(img)) out.push(img);
      }
      next.push(...l.folders);
    }
    level = next;
  }
  return out;
}

/** Small seeded PRNG so a shuffle is stable for one screensaver session. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Indices in display order: as listed, or shuffled (Fisher–Yates) with a seed. */
export function slideOrder(count: number, shuffle: boolean, seed = 1): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  if (!shuffle) return order;
  const rand = mulberry32(seed);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function basicAuth(username: string, password: string): string | undefined {
  if (!username && !password) return undefined;
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return `Basic ${btoa(bin)}`;
}

/** Long edge to scale an uploaded photo to: screen-sized, not camera-sized. */
export function fitWithin(width: number, height: number, maxEdge: number): { width: number; height: number } | null {
  if (!width || !height || Math.max(width, height) <= maxEdge) return null;
  return width >= height
    ? { width: maxEdge, height: Math.round((height / width) * maxEdge) }
    : { width: Math.round((width / height) * maxEdge), height: maxEdge };
}
