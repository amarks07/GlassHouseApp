/**
 * Garage door geofence (Android / iOS app only).
 *
 * The OS watches a circle around home and wakes this task on enter / exit, even
 * when the app is closed. The task then talks to Home Assistant over its REST
 * API — no React, no websocket — so it can run headless in the background.
 *
 * Safety rules:
 *  - Arriving only opens the door if we saw you *leave* first, and you were gone
 *    for at least `garageAutoMinAway` minutes. That ignores the "enter" event the
 *    OS sends when the fence is first registered while you're home, and GPS
 *    jitter at the edge of the circle.
 *  - It only opens a door that Home Assistant reports as closed, and only closes
 *    one that's open, so a stale event can't reverse something you just did.
 */
import { accessTokenFor } from '@/ha/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GeofencingEventType, type LocationRegion } from 'expo-location';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { loadJSON, saveJSON } from '@/state/storage';
import { decideGarageAction } from './decide';
import { defaultSettings, SETTINGS_KEY, type Settings } from '@/state/settings';

export const GARAGE_TASK = 'glass-house-garage-geofence';
const STATE_KEY = 'glass-home/garage-geofence/v1';
const LOG_LIMIT = 20;

export const geofenceSupported = Platform.OS === 'android' || Platform.OS === 'ios';

export interface GarageLogEntry {
  at: number;
  event: 'arrive' | 'leave';
  /** what was done, or why nothing was */
  result: string;
  ok: boolean;
}

interface GeofenceState {
  lastLeftAt: number | null;
  log: GarageLogEntry[];
}

const emptyState: GeofenceState = { lastLeftAt: null, log: [] };

export async function loadGarageLog(): Promise<GarageLogEntry[]> {
  return (await loadJSON(STATE_KEY, emptyState)).log;
}

async function record(state: GeofenceState, entry: Omit<GarageLogEntry, 'at'>, patch?: Partial<GeofenceState>) {
  await saveJSON(STATE_KEY, { ...state, ...patch, log: [{ at: Date.now(), ...entry }, ...state.log].slice(0, LOG_LIMIT) });
}

async function ha(settings: Settings, path: string, body?: object) {
  const res = await fetch(`${settings.haUrl.replace(/\/$/, '')}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${await accessTokenFor(settings)}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`Home Assistant answered ${res.status}`);
  return res.json();
}

async function handle(event: 'arrive' | 'leave') {
  const settings = await loadJSON<Settings>(SETTINGS_KEY, defaultSettings);
  let state = await loadJSON(STATE_KEY, emptyState);
  const leftPatch = event === 'leave' ? { lastLeftAt: Date.now() } : { lastLeftAt: null };
  const doors = settings.garageAutoEntities ?? [];

  if (!settings.garageAutoEnabled || doors.length === 0) return;
  if (settings.demoMode || !settings.haUrl || !(settings.haToken || settings.haAuth)) {
    await record(state, { event, result: 'Not connected to Home Assistant', ok: false }, leftPatch);
    return;
  }
  // decide against the departure time from *before* this event, for every door
  const lastLeftAt = state.lastLeftAt;
  for (const door of doors) {
    try {
      const entity = await ha(settings, `/api/states/${door}`);
      const name = String(entity.attributes?.friendly_name ?? door);
      const decision = decideGarageAction({
        event,
        doorState: String(entity.state),
        openOnArrive: settings.garageAutoOpen,
        closeOnLeave: settings.garageAutoClose,
        lastLeftAt,
        minAwayMinutes: settings.garageAutoMinAway,
        now: Date.now(),
      });
      if (decision.service) await ha(settings, `/api/services/cover/${decision.service}`, { entity_id: door });
      await record(state, { event, result: `${name}: ${decision.reason}`, ok: true }, leftPatch);
    } catch (e) {
      await record(state, { event, result: `${door}: ${e instanceof Error ? e.message : 'Request failed'}`, ok: false }, leftPatch);
    }
    state = await loadJSON(STATE_KEY, emptyState);
  }
}

// Must run at module load (global scope): when the OS wakes the app in the
// background no components are mounted.
if (geofenceSupported && !TaskManager.isTaskDefined(GARAGE_TASK)) {
  TaskManager.defineTask<{ eventType: GeofencingEventType; region: LocationRegion }>(GARAGE_TASK, async ({ data, error }) => {
    if (error || !data) return;
    if (data.eventType === GeofencingEventType.Enter) await handle('arrive');
    else if (data.eventType === GeofencingEventType.Exit) await handle('leave');
  });
}

/** Ask for "while using" then "all the time" location. Returns a user-facing problem, or null when granted. */
export async function requestGeofencePermission(): Promise<string | null> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return 'Location permission was denied.';
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== 'granted') return 'Choose "Allow all the time" for location so the garage works while the app is closed.';
  return null;
}

export async function hasGeofencePermission(): Promise<boolean> {
  if (!geofenceSupported) return false;
  const bg = await Location.getBackgroundPermissionsAsync();
  return bg.status === 'granted';
}

/** Start, update or stop the OS geofence to match settings. Safe to call often. */
export type FenceConfig = Pick<Settings, 'garageAutoEnabled' | 'garageAutoEntities' | 'garageAutoHome' | 'garageAutoRadius' | 'garageAutoOpen' | 'garageAutoClose'>;

export function pickFence(s: Settings): FenceConfig {
  const { garageAutoEnabled, garageAutoEntities, garageAutoHome, garageAutoRadius, garageAutoOpen, garageAutoClose } = s;
  return { garageAutoEnabled, garageAutoEntities, garageAutoHome, garageAutoRadius, garageAutoOpen, garageAutoClose };
}

export async function syncGarageGeofence(settings: FenceConfig): Promise<void> {
  if (!geofenceSupported) return;
  const home = settings.garageAutoHome;
  const want = settings.garageAutoEnabled && (settings.garageAutoEntities?.length ?? 0) > 0 && !!home && (settings.garageAutoOpen || settings.garageAutoClose);
  try {
    const running = await Location.hasStartedGeofencingAsync(GARAGE_TASK);
    if (!want || !home) {
      if (running) await Location.stopGeofencingAsync(GARAGE_TASK);
      return;
    }
    if (!(await hasGeofencePermission())) return;
    // starting again with new regions replaces the old ones
    await Location.startGeofencingAsync(GARAGE_TASK, [
      { identifier: 'home', latitude: home.latitude, longitude: home.longitude, radius: settings.garageAutoRadius, notifyOnEnter: true, notifyOnExit: true },
    ]);
  } catch {
    // location services off or unavailable; the settings screen shows status
  }
}

export async function clearGarageLog() {
  await AsyncStorage.removeItem(STATE_KEY);
}
