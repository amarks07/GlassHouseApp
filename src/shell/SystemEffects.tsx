import { useKeepAwake } from 'expo-keep-awake';
import { NavigationBar } from 'expo-navigation-bar';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { pickFence, syncGarageGeofence } from '@/automation/garage';
import { flushPendingPresence, syncPresenceGeofence } from '@/presence/task';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { cameraOpenStore } from '@/sheets/context';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';

function KeepAwake() {
  useKeepAwake('glass-house');
  return null;
}

/** Applies display settings: fullscreen (hide system bars), keep awake, orientation lock. */
export function SystemEffects() {
  const { settings, loaded } = useSettings();
  // light-coloured bar icons on the dark theme, dark icons on the light theme
  const barStyle = usePalette().scheme === 'light' ? 'dark' : 'light';

  // A camera opens full screen in landscape on every device. Otherwise phones stay upright and
  // tablets / wall displays follow the orientation setting.
  const { isPhone } = useLayoutMetrics();
  const cameraOpen = useSyncExternalStore(cameraOpenStore.subscribe, cameraOpenStore.get, cameraOpenStore.get);
  useEffect(() => {
    if (!loaded || Platform.OS === 'web') return;
    const O = ScreenOrientation.OrientationLock;
    const lock = cameraOpen
      ? O.LANDSCAPE
      : isPhone
        ? O.PORTRAIT_UP
        : settings.orientation === 'landscape'
        ? O.LANDSCAPE
        : settings.orientation === 'portrait'
          ? O.PORTRAIT_UP
          : null;
    (lock === null ? ScreenOrientation.unlockAsync() : ScreenOrientation.lockAsync(lock)).catch(() => {});
    // leaving the camera: snap back to portrait right away
  }, [loaded, settings.orientation, isPhone, cameraOpen]);

  // Keep the OS garage geofence in step with settings (no-op on web). Keyed on
  // just the fields it uses so unrelated setting changes don't re-register it.
  const fence = JSON.stringify(pickFence(settings));
  useEffect(() => {
    if (loaded) syncGarageGeofence(JSON.parse(fence));
  }, [loaded, fence]);

  // Same for this phone's home / away geofence; and send a report that couldn't get through
  const presenceFence = JSON.stringify({ phonePresence: settings.phonePresence });
  useEffect(() => {
    if (!loaded) return;
    syncPresenceGeofence(JSON.parse(presenceFence));
    flushPendingPresence().catch(() => {});
  }, [loaded, presenceFence]);

  // Browsers only allow fullscreen after a user gesture: enter it on the first touch.
  useEffect(() => {
    if (!loaded || Platform.OS !== 'web' || !settings.fullscreen || typeof document === 'undefined') return;
    const enter = () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    };
    document.addEventListener('pointerdown', enter, { once: true });
    return () => document.removeEventListener('pointerdown', enter);
  }, [loaded, settings.fullscreen]);

  return (
    <>
      <StatusBar style={barStyle} hidden={loaded && settings.fullscreen} />
      {Platform.OS === 'android' && <NavigationBar style={barStyle} hidden={loaded && settings.fullscreen} />}
      {loaded && settings.keepAwake && Platform.OS !== 'web' && <KeepAwake />}
    </>
  );
}
