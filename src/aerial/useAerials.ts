import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { useSettings } from '@/state/settings';
import { AERIAL_SOURCES, aerialUrlForPlatform, decodeUtf8, needsRefresh, parseAerialEntries, untarFile, type AerialVideo } from './feed';

const CACHE_KEY = 'glass-home/aerial-catalog/v1';

interface Catalog {
  at: number;
  source: string;
  quality: string;
  videos: AerialVideo[];
}

async function fetchCatalog(source: string, quality: '1080' | '4k'): Promise<AerialVideo[]> {
  const res = await fetch(aerialUrlForPlatform(source, Platform.OS));
  if (!res.ok) throw new Error(`${new URL(source).host} answered ${res.status}`);
  let json: unknown;
  if (/\.json(\?|$)/i.test(source)) json = await res.json();
  else {
    const file = untarFile(new Uint8Array(await res.arrayBuffer()), (n) => /(^|\/)entries\.json$/.test(n));
    if (!file) throw new Error('That bundle has no entries.json');
    json = JSON.parse(decodeUtf8(file));
  }
  const videos = parseAerialEntries(json, quality);
  if (!videos.length) throw new Error('No videos in the catalog');
  return videos;
}

/** Downloads Apple's catalog (or your mirror), trying each known bundle until one works. */
export async function loadAerialCatalog(feedUrl: string, quality: '1080' | '4k'): Promise<Catalog> {
  const sources = feedUrl.trim() ? [feedUrl.trim()] : AERIAL_SOURCES;
  let last: unknown = null;
  for (const source of sources) {
    try {
      const videos = await fetchCatalog(source, quality);
      const cat = { at: Date.now(), source, quality, videos };
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cat)).catch(() => {});
      return cat;
    } catch (e) {
      last = e;
    }
  }
  const msg = last instanceof Error ? last.message : String(last);
  if (/ssl|certif|trust anchor/i.test(msg)) throw new Error('Couldn’t get the Aerial catalog: this device doesn’t trust the server’s certificate. If you use a catalog address, make sure it has a valid certificate (or use http on your own network).');
  throw new Error(
    Platform.OS === 'web' && /fetch|network|load failed|cors/i.test(msg)
      ? 'A browser can’t read Apple’s catalog directly (it blocks cross-site requests). Aerials work in the Android app, or point “Catalog address” at a copy that allows it.'
      : `Couldn’t get the Aerial catalog: ${msg}`,
  );
}

export type AerialStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * The Aerial video list. Uses the copy saved on the device and checks Apple again once it's
 * older than the chosen interval (weekly or monthly), so new videos show up on their own.
 */
export function useAerials(active: boolean) {
  const { settings } = useSettings();
  const cfg = settings.aerial;
  const [state, setState] = useState<{ status: AerialStatus; catalog: Catalog | null; error?: string }>({ status: 'idle', catalog: null });

  const refresh = useCallback(
    async (force = false) => {
      let cached: Catalog | null = null;
      try {
        const raw = await AsyncStorage.getItem(CACHE_KEY);
        cached = raw ? (JSON.parse(raw) as Catalog) : null;
      } catch {
        cached = null;
      }
      // a different quality or catalog address means the saved list doesn't apply
      const sameSource = !!cached && cached.quality === cfg.quality && (cfg.feedUrl.trim() ? cached.source === cfg.feedUrl.trim() : cached.source.includes('apple.com'));
      if (cached && sameSource && !force && !needsRefresh(cached.at, Date.now(), cfg.refreshDays)) {
        setState({ status: 'ready', catalog: cached });
        return;
      }
      // show what we have while checking for new videos
      setState({ status: cached?.videos.length ? 'ready' : 'loading', catalog: cached });
      try {
        const fresh = await loadAerialCatalog(cfg.feedUrl, cfg.quality);
        setState({ status: 'ready', catalog: fresh });
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        setState(cached?.videos.length ? { status: 'ready', catalog: cached, error } : { status: 'error', catalog: null, error });
      }
    },
    [cfg.feedUrl, cfg.quality, cfg.refreshDays],
  );

  useEffect(() => {
    if (!active) return;
    let alive = true;
    Promise.resolve().then(() => {
      if (alive) refresh();
    });
    return () => {
      alive = false;
    };
  }, [active, refresh]);

  return { ...state, videos: state.catalog?.videos ?? [], refresh, cfg };
}
