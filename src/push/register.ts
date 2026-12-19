/** Push registration on Android / iOS (register.web.ts: not available in a browser). */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { ALERT_CHANNEL } from './push';

export const pushSupported = true;

export function deviceLabel(): string {
  return Device.deviceName || [Device.manufacturer, Device.modelName].filter(Boolean).join(' ') || (Device.deviceType === Device.DeviceType.TABLET ? 'Tablet' : 'Phone');
}

/** The camera-alerts channel: heads-up, sound, shown on the lock screen. */
export async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ALERT_CHANNEL, {
    name: 'Camera alerts',
    description: 'A camera spotted a person, vehicle, animal, package, doorbell press or motion',
    importance: 7 /* AndroidImportance.MAX */,
    vibrationPattern: [0, 250, 150, 250],
    lockscreenVisibility: 1 /* AndroidNotificationVisibility.PUBLIC */,
    sound: 'default',
    enableVibrate: true,
  });
}

/** Explains the usual reasons a token can't be had. */
function explain(e: unknown): Error {
  const m = e instanceof Error ? e.message : String(e);
  if (/firebase|FCM|google-services|SERVICE_NOT_AVAILABLE/i.test(m))
    return new Error(`This build of Haus Marks isn't set up for push yet (Firebase): add google-services.json and the FCM key to EAS, then build again. (${m})`);
  return new Error(m);
}

/** This device's Expo push token, asking for notification permission if needed. */
export async function getPushToken(ask = true): Promise<string> {
  if (!Device.isDevice) throw new Error('Push notifications need a real phone or tablet, not an emulator.');
  await ensureChannel();
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted' && ask) status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') throw new Error('Notifications are turned off for Haus Marks. Turn them on in Android Settings → Apps → Haus Marks → Notifications.');
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  const projectId = extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error('This build has no EAS project id. Run `eas init` in the project (it adds the id to app.json) and build again.');
  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch (e) {
    throw explain(e);
  }
}
