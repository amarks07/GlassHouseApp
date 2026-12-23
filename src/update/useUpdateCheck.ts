import Constants from 'expo-constants';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { loadJSON, saveJSON } from '@/state/storage';
import { CHECK_EVERY_MS, RELEASES_API, RELEASES_PAGE, buildFromVersionFile, isNewer, releaseFromGitHub, type ReleaseInfo } from './version';

/*
 * One shared update check for the whole app: the banner and Settings → About read the same
 * state. Android asks GitHub for the latest release; the web build asks its own server for
 * /version.json and offers a reload.
 */

export type UpdateStatus = 'idle' | 'checking' | 'current' | 'available' | 'offline' | 'error';

export interface UpdateState {
  status: UpdateStatus;
  /** the newer release (Android) or build (web), when status is "available" */
  latest: ReleaseInfo | null;
  /** version the user chose "Later" for: the banner stays hidden until a newer one comes out */
  dismissed: string | null;
  /** last finished check (ms), for "Checked 5 min ago" */
  checkedAt: number | null;
}

export const currentVersion = Constants.expoConfig?.version ?? '0.0.0';
/** set by `npm run build:web`; missing in dev, so the web check stays off there */
const WEB_BUILD = process.env.EXPO_PUBLIC_BUILD_ID ?? '';
/** installed from Google Play (EAS profile "play"): Play updates the app, and its rules forbid offering another way */
export const fromPlay = process.env.EXPO_PUBLIC_STORE === 'play';
const PLAY_PAGE = 'https://play.google.com/store/apps/details?id=com.amarks07.glasshouse';
const STORE_KEY = 'glasshouse.update';

let state: UpdateState = { status: 'idle', latest: null, dismissed: null, checkedAt: null };
const listeners = new Set<() => void>();
function set(patch: Partial<UpdateState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** whether this build can check at all (not in web dev builds) */
export const updatesSupported = (Platform.OS === 'android' && !fromPlay) || (Platform.OS === 'web' && !!WEB_BUILD);

let inFlight: Promise<void> | null = null;

async function fetchJSON(url: string): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      cache: 'no-store',
      headers: Platform.OS === 'web' ? undefined : { Accept: 'application/vnd.github+json' },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function findLatest(): Promise<ReleaseInfo | null> {
  if (Platform.OS === 'web') {
    const file = buildFromVersionFile(await fetchJSON(`/version.json?t=${Date.now()}`));
    if (!file || file.build === WEB_BUILD) return null;
    return { version: file.version || currentVersion, notes: '', pageUrl: RELEASES_PAGE, apkUrl: null, publishedAt: null, build: file.build };
  }
  const release = releaseFromGitHub(await fetchJSON(RELEASES_API));
  return release && isNewer(release.version, currentVersion) ? release : null;
}

/** Checks now (joins a check already running). Never throws. */
export function checkForUpdate(): Promise<void> {
  if (!updatesSupported) return Promise.resolve();
  if (inFlight) return inFlight;
  set({ status: 'checking' });
  inFlight = findLatest()
    .then((latest) => set({ status: latest ? 'available' : 'current', latest, checkedAt: Date.now() }))
    .catch((e: unknown) => {
      // fetch rejects with a TypeError when there is no connection; an abort is a timeout
      const offline = e instanceof TypeError || (e instanceof Error && e.name === 'AbortError');
      set({ status: offline ? 'offline' : 'error', checkedAt: Date.now() });
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** Hide the banner for this version (Settings → About still offers it). */
export function dismissUpdate() {
  const v = state.latest ? keyOf(state.latest) : null;
  set({ dismissed: v });
  saveJSON(STORE_KEY, { dismissed: v });
}

/** Android: download the APK (the browser hands it to the installer). Web: load the new build. */
export function installUpdate() {
  const latest = state.latest;
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.location.reload();
    return;
  }
  Linking.openURL(latest?.apkUrl ?? latest?.pageUrl ?? RELEASES_PAGE).catch(() => {});
}

export function openPlayStore() {
  Linking.openURL(PLAY_PAGE).catch(() => {});
}

export function openReleaseNotes() {
  Linking.openURL(state.latest?.pageUrl ?? RELEASES_PAGE).catch(() => {});
}

/** the web build compares build ids, so a reload is offered even when the version number didn't change */
function keyOf(r: ReleaseInfo): string {
  return r.build ?? r.version;
}

export function useUpdateState(): UpdateState & { showBanner: boolean } {
  const s = useSyncExternalStore(subscribe, () => state, () => state);
  return { ...s, showBanner: s.status === 'available' && !!s.latest && keyOf(s.latest) !== s.dismissed };
}

let started = false;

/** Mount once (root layout): checks shortly after launch, every few hours, and when the app comes back to the front. */
export function useUpdateChecks() {
  useEffect(() => {
    if (!updatesSupported || started) return;
    started = true;
    let last = 0;
    const run = () => {
      last = Date.now();
      void checkForUpdate();
    };
    loadJSON<{ dismissed: string | null }>(STORE_KEY, { dismissed: null }).then((saved) => set({ dismissed: saved.dismissed }));
    // let the dashboard load first
    const first = setTimeout(run, 8000);
    const timer = setInterval(run, CHECK_EVERY_MS);
    const sub = AppState.addEventListener('change', (s) => {
      // coming back to the front: check again if it's been a while (phones sit in the background for days)
      if (s === 'active' && Date.now() - last > 30 * 60 * 1000) run();
    });
    return () => {
      started = false;
      clearTimeout(first);
      clearInterval(timer);
      sub.remove();
    };
  }, []);
}
