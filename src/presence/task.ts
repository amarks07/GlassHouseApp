/**
 * Phone presence, in the background (Android / iOS app). The OS watches a circle around
 * home and wakes this task on enter / exit, even when Haus Marks is closed; the task sets
 * this phone's home / away entity in Home Assistant over its REST API (no React, no
 * websocket). Leaving, the phone is usually off your Wi-Fi already, so it uses the
 * "away from home" address. A report that can't get through is kept and sent next time.
 */
import { accessTokenFor } from '@/ha/auth';
import { GeofencingEventType, type LocationRegion } from 'expo-location';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { defaultSettings, SETTINGS_KEY, type Settings } from '@/state/settings';
import { loadJSON, saveJSON } from '@/state/storage';
import { AWAY, clampRadius, HOME, urlsFor } from './presence';

export const PRESENCE_TASK = 'glass-house-presence-geofence';
const STATE_KEY = 'glass-home/presence/v1';
const LOG_LIMIT = 20;

export const presenceSupported = Platform.OS === 'android' || Platform.OS === 'ios';

export interface PresenceLogEntry {
  at: number;
  state: typeof HOME | typeof AWAY;
  result: string;
  ok: boolean;
}
interface PresenceState {
  /** a report that couldn't be delivered yet */
  pending: (typeof HOME | typeof AWAY) | null;
  log: PresenceLogEntry[];
}
const empty: PresenceState = { pending: null, log: [] };

export async function loadPresenceLog(): Promise<PresenceLogEntry[]> {
  return (await loadJSON(STATE_KEY, empty)).log;
}

async function post(url: string, token: string, path: string, body: object) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(`${url}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`Home Assistant answered ${res.status}`);
  } finally {
    clearTimeout(t);
  }
}

/** Set this phone's entity, trying the home and away-from-home addresses. Logs the outcome. */
export async function reportPresence(state: typeof HOME | typeof AWAY, event: 'arrive' | 'leave' | 'check' = state === HOME ? 'arrive' : 'leave'): Promise<boolean> {
  const settings = await loadJSON<Settings>(SETTINGS_KEY, defaultSettings);
  const p = settings.phonePresence;
  const saved = await loadJSON(STATE_KEY, empty);
  if (!p?.enabled || !p.entityId || settings.demoMode || !(settings.haToken || settings.haAuth)) return false;
  const errors: string[] = [];
  for (const url of urlsFor(event, settings.haUrl, settings.haRemoteUrl ?? '')) {
    try {
      // a signed-in phone refreshes its access through the same address (away, that's the remote one)
      const token = await accessTokenFor({ ...settings, haUrl: url });
      await post(url, token, '/api/services/input_select/select_option', { entity_id: p.entityId, option: state });
      await saveJSON(STATE_KEY, { pending: null, log: [{ at: Date.now(), state, result: `Sent via ${url.replace(/^https?:\/\//, '')}`, ok: true }, ...saved.log].slice(0, LOG_LIMIT) });
      return true;
    } catch (e) {
      errors.push(`${url.replace(/^https?:\/\//, '')}: ${e instanceof Error ? e.message : 'no answer'}`);
    }
  }
  await saveJSON(STATE_KEY, {
    pending: state,
    log: [{ at: Date.now(), state, result: `Not sent yet (${errors.join('; ') || 'no address'}) — will retry`, ok: false }, ...saved.log].slice(0, LOG_LIMIT),
  });
  return false;
}

/** Send a report that couldn't get through earlier (called when the app opens). */
export async function flushPendingPresence(): Promise<void> {
  const saved = await loadJSON(STATE_KEY, empty);
  if (saved.pending) await reportPresence(saved.pending, 'check');
}

// Must run at module load: when the OS wakes the app in the background nothing is mounted.
if (presenceSupported && !TaskManager.isTaskDefined(PRESENCE_TASK)) {
  TaskManager.defineTask<{ eventType: GeofencingEventType; region: LocationRegion }>(PRESENCE_TASK, async ({ data, error }) => {
    if (error || !data) return;
    if (data.eventType === GeofencingEventType.Enter) await reportPresence(HOME, 'arrive');
    else if (data.eventType === GeofencingEventType.Exit) await reportPresence(AWAY, 'leave');
  });
}

export type PresenceFence = Pick<Settings, 'phonePresence'>;

/** Start, move or stop the geofence to match settings. Safe to call often. */
export async function syncPresenceGeofence({ phonePresence: p }: PresenceFence): Promise<void> {
  if (!presenceSupported) return;
  try {
    const running = await Location.hasStartedGeofencingAsync(PRESENCE_TASK);
    if (!p?.enabled || !p.entityId || !p.home) {
      if (running) await Location.stopGeofencingAsync(PRESENCE_TASK);
      return;
    }
    const bg = await Location.getBackgroundPermissionsAsync();
    if (bg.status !== 'granted') return;
    await Location.startGeofencingAsync(PRESENCE_TASK, [
      { identifier: 'home', latitude: p.home.latitude, longitude: p.home.longitude, radius: clampRadius(p.radius), notifyOnEnter: true, notifyOnExit: true },
    ]);
  } catch {
    // location off or unavailable; Settings shows the status
  }
}
