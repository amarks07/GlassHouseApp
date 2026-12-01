import type { ImageSource } from 'expo-image';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { useHass } from '@/ha/HomeAssistantProvider';
import { useSettings, type SlideshowSettings } from '@/state/settings';
import { basicAuth, crawl, parseHaBrowse, parseHtmlIndex, parseWebdavListing, type HaMediaNode, type Listing } from './sources';

/** a photo reference: a uri / data url, an HA media id, a NAS url, or a bundled demo asset */
export type SlideItem = string | number;

const MAX_PHOTOS = 2000;
const CACHE_MS = 30 * 60_000;

/** bundled assets (a number on native, an asset object on web) */
export const DEMO_PHOTOS: SlideItem[] = [
  require('../../assets/images/demo-photos/photo-1.jpg'),
  require('../../assets/images/demo-photos/photo-2.jpg'),
  require('../../assets/images/demo-photos/photo-3.jpg'),
  require('../../assets/images/demo-photos/photo-4.jpg'),
];

/* ---------- Home Assistant media browser (also feeds the folder picker) ---------- */

const DEMO_ROOT: HaMediaNode = {
  title: 'Media',
  media_content_id: '',
  can_expand: true,
  children: [
    { title: 'My media', media_content_id: 'media-source://media_source/local/.', media_class: 'directory', can_expand: true },
    { title: 'NAS Photos', media_content_id: 'media-source://media_source/nas_photos/.', media_class: 'directory', can_expand: true },
    { title: 'Radio Browser', media_content_id: 'media-source://radio_browser', media_class: 'directory', can_expand: true },
  ],
};
const DEMO_NAS: HaMediaNode = {
  title: 'NAS Photos',
  media_content_id: 'media-source://media_source/nas_photos/.',
  can_expand: true,
  children: [
    { title: 'Family', media_content_id: 'media-source://media_source/nas_photos/Family', media_class: 'directory', can_expand: true },
    ...DEMO_PHOTOS.map((_, i) => ({
      title: `photo-${i + 1}.jpg`,
      media_content_id: `demo:${i}`,
      media_class: 'image',
      media_content_type: 'image/jpeg',
    })),
  ],
};

type Send = <T>(msg: Record<string, unknown>) => Promise<T>;

export async function browseHa(send: Send, demo: boolean, id: string): Promise<HaMediaNode> {
  if (demo) {
    if (!id) return DEMO_ROOT;
    if (id.startsWith('media-source://media_source/nas_photos')) return { ...DEMO_NAS, media_content_id: id, title: id.endsWith('Family') ? 'Family' : 'NAS Photos' };
    return { title: id.split('/').pop() ?? 'Folder', media_content_id: id, children: [] };
  }
  return send<HaMediaNode>(id ? { type: 'media_source/browse_media', media_content_id: id } : { type: 'media_source/browse_media' });
}

/* ---------- direct NAS (WebDAV / web folder) ---------- */

async function listNas(url: string, auth?: string): Promise<Listing> {
  const headers: Record<string, string> = auth ? { Authorization: auth } : {};
  // WebDAV first (Synology, QNAP, TrueNAS, Nextcloud…), then a plain directory page
  try {
    const res = await fetch(url, { method: 'PROPFIND', headers: { ...headers, Depth: '1' } });
    if (res.status === 401) throw new Error('The NAS rejected the username or password.');
    if (res.ok || res.status === 207) {
      const body = await res.text();
      if (/multistatus/i.test(body)) return parseWebdavListing(body, url);
    }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('The NAS')) throw e;
  }
  const res = await fetch(url, { headers });
  if (res.status === 401) throw new Error('The NAS rejected the username or password.');
  if (!res.ok) throw new Error(`The NAS answered ${res.status}.`);
  return parseHtmlIndex(await res.text(), url);
}

/* ---------- listing for the current settings ---------- */

export interface ListDeps {
  send: Send;
  demo: boolean;
}

export async function listSlideshow(cfg: SlideshowSettings, deps: ListDeps): Promise<SlideItem[]> {
  const depth = cfg.includeSubfolders ? 3 : 0;
  if (cfg.source === 'device') return cfg.photos;
  if (cfg.source === 'ha') {
    if (!cfg.haFolder) {
      if (deps.demo) return DEMO_PHOTOS;
      throw new Error('Choose a Home Assistant media folder first.');
    }
    const ids = await crawl(cfg.haFolder, async (id) => parseHaBrowse(await browseHa(deps.send, deps.demo, id)), { depth, max: MAX_PHOTOS });
    return ids.map((id) => (id.startsWith('demo:') ? DEMO_PHOTOS[Number(id.slice(5))] : id));
  }
  if (!cfg.nasUrl) throw new Error('Enter the address of a NAS folder first.');
  let root = cfg.nasUrl.trim();
  if (!/^https?:\/\//i.test(root)) root = `http://${root}`;
  if (!root.endsWith('/')) root += '/';
  const auth = basicAuth(cfg.nasUser, cfg.nasPassword);
  return crawl(root, (u) => listNas(u, auth), { depth, max: MAX_PHOTOS });
}

/** Turn one item into something <Image> can show. HA media is signed on demand; NAS photos carry auth. */
export async function resolveSlide(item: SlideItem, cfg: SlideshowSettings, deps: ListDeps & { haUrl: string }): Promise<ImageSource | number> {
  if (typeof item === 'number') return item;
  // bundled assets come back as an asset object/number from require(); pass them straight through
  if (DEMO_PHOTOS.includes(item)) return typeof item === 'string' ? { uri: item } : (item as ImageSource | number);
  if (cfg.source === 'ha') {
    const res = await deps.send<{ url: string }>({ type: 'media_source/resolve_media', media_content_id: item, expires: 3600 });
    return { uri: res.url.startsWith('http') ? res.url : `${deps.haUrl}${res.url}` };
  }
  if (cfg.source === 'nas') {
    const auth = basicAuth(cfg.nasUser, cfg.nasPassword);
    if (!auth) return { uri: item };
    if (Platform.OS === 'web') {
      // browsers can't add headers to <img>; fetch it ourselves
      const res = await fetch(item, { headers: { Authorization: auth } });
      if (!res.ok) throw new Error(String(res.status));
      return { uri: URL.createObjectURL(await res.blob()) };
    }
    return { uri: item, headers: { Authorization: auth } };
  }
  return { uri: item };
}

let cache: { key: string; at: number; items: SlideItem[] } | null = null;

export type SlideshowStatus = 'off' | 'loading' | 'ready' | 'empty' | 'error';

/**
 * The photos for the screensaver. Lists them when the screensaver starts (cached for 30 min
 * so a big NAS folder isn't re-walked every time), and resolves each one just before it shows.
 */
export function useSlideshow(active: boolean) {
  const { settings } = useSettings();
  const { sendMessage, status: haStatus, haUrl } = useHass();
  const cfg = settings.slideshow;
  const demo = haStatus === 'demo';
  const enabled = active && settings.screensaverStyle === 'photos';
  const key = JSON.stringify([cfg.source, cfg.photos.length, cfg.photos[0], cfg.haFolder, cfg.nasUrl, cfg.nasUser, cfg.includeSubfolders, demo]);
  const [state, setState] = useState<{ status: SlideshowStatus; items: SlideItem[]; error?: string }>({ status: 'off', items: [] });

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const fresh = cache && cache.key === key && Date.now() - cache.at < CACHE_MS ? cache.items : null;
    Promise.resolve()
      .then(() => {
        if (fresh) return fresh;
        if (alive) setState((s) => ({ ...s, status: 'loading' }));
        return listSlideshow(cfg, { send: sendMessage, demo });
      })
      .then((items) => {
        cache = { key, at: Date.now(), items };
        if (alive) setState({ status: items.length ? 'ready' : 'empty', items });
      })
      .catch((e: unknown) => {
        if (alive) setState({ status: 'error', items: [], error: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      alive = false;
    };
    // cfg is captured through `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, sendMessage]);

  const resolve = useCallback((item: SlideItem) => resolveSlide(item, cfg, { send: sendMessage, demo, haUrl }), [cfg, sendMessage, demo, haUrl]);
  return { ...state, status: enabled ? state.status : ('off' as const), resolve, cfg };
}
