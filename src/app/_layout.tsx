import { BlurTargetView } from 'expo-blur';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Background } from '@/components/Background';
import { BlurTargetContext, type BlurTargetRef } from '@/components/Glass';
import { HomeAssistantProvider } from '@/ha/HomeAssistantProvider';
import { AppShell } from '@/shell/AppShell';
import { Screensaver, useIdleScreensaver } from '@/shell/Screensaver';
import { SystemEffects } from '@/shell/SystemEffects';
import { AlertsEngine, PresenceEngine } from '@/alerts/engines';
import { NotificationsFeed } from '@/alerts/seen';
import { Onboarding } from '@/shell/Onboarding';
import { SheetHost } from '@/sheets/SheetHost';
import { DashboardsProvider } from '@/state/dashboards';
import { SettingsProvider, useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Root() {
  const target = useRef(null) as unknown as BlurTargetRef;
  const { loaded, settings } = useSettings();
  const p = usePalette();
  const { asleep, poke, wake } = useIdleScreensaver();

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => {});
  }, [loaded]);

  return (
    <View
      style={[styles.root, { backgroundColor: p.scheme === 'light' ? '#e9ecf2' : '#0d0d12' }]}
      onStartShouldSetResponderCapture={() => {
        poke();
        return false;
      }}>
      {/* Everything glass blurs this: keep it the only child of the blur target. */}
      <BlurTargetView ref={target} style={StyleSheet.absoluteFill}>
        <Background />
      </BlurTargetView>
      <BlurTargetContext.Provider value={target}>
        {!loaded ? null : settings.onboarded ? (
          <>
            <SheetHost>
              <AppShell />
              <AlertsEngine />
              <PresenceEngine />
            </SheetHost>
            <NotificationsFeed />
            <Screensaver visible={asleep} onWake={wake} />
          </>
        ) : (
          <Onboarding />
        )}
      </BlurTargetContext.Provider>
      <SystemEffects />
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SettingsProvider>
          <HomeAssistantProvider>
            <DashboardsProvider>
              <Root />
            </DashboardsProvider>
          </HomeAssistantProvider>
        </SettingsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
