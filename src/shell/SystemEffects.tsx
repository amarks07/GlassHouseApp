import { useKeepAwake } from 'expo-keep-awake';
import { NavigationBar } from 'expo-navigation-bar';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { useSettings } from '@/state/settings';

function KeepAwake() {
  useKeepAwake('glass-home');
  return null;
}

/** Applies display settings: fullscreen (hide system bars), keep awake, orientation lock. */
export function SystemEffects() {
  const { settings, loaded } = useSettings();

  useEffect(() => {
    if (!loaded || Platform.OS === 'web') return;
    const lock =
      settings.orientation === 'landscape'
        ? ScreenOrientation.OrientationLock.LANDSCAPE
        : settings.orientation === 'portrait'
          ? ScreenOrientation.OrientationLock.PORTRAIT_UP
          : null;
    (lock === null ? ScreenOrientation.unlockAsync() : ScreenOrientation.lockAsync(lock)).catch(() => {});
  }, [loaded, settings.orientation]);

  // Browsers only allow fullscreen after a user gesture: enter it on the first touch.
  useEffect(() => {
    if (Platform.OS !== 'web' || !settings.fullscreen || typeof document === 'undefined') return;
    const enter = () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    };
    document.addEventListener('pointerdown', enter, { once: true });
    return () => document.removeEventListener('pointerdown', enter);
  }, [settings.fullscreen]);

  return (
    <>
      <StatusBar style="light" hidden={loaded && settings.fullscreen} />
      {Platform.OS === 'android' && <NavigationBar style="light" hidden={loaded && settings.fullscreen} />}
      {loaded && settings.keepAwake && Platform.OS !== 'web' && <KeepAwake />}
    </>
  );
}
