/**
 * The old on-phone garage geofence (before the garage moved into a Home Assistant
 * automation, see ./garageAuto.ts). It only needed the app to wake in the background and
 * reach Home Assistant's home address, which often failed with the app closed. Kept so the
 * fence it registered can be stopped on phones that still have it.
 */
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

export const GARAGE_TASK = 'glass-house-garage-geofence';

export const geofenceSupported = Platform.OS === 'android' || Platform.OS === 'ios';

// The OS may still deliver an event for the old fence before it's stopped: do nothing with it.
if (geofenceSupported && !TaskManager.isTaskDefined(GARAGE_TASK)) {
  TaskManager.defineTask(GARAGE_TASK, async () => {});
}

/** Stop the old garage geofence if this phone still runs it. */
export async function stopLegacyGarageGeofence(): Promise<void> {
  if (!geofenceSupported) return;
  try {
    if (await Location.hasStartedGeofencingAsync(GARAGE_TASK)) await Location.stopGeofencingAsync(GARAGE_TASK);
  } catch {
    // location services off; nothing is running then
  }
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
