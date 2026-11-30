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
import { SheetHost } from '@/sheets/SheetHost';
import { DashboardsProvider } from '@/state/dashboards';
import { SettingsProvider, useSettings } from '@/state/settings';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Root() {
  const target = useRef(null) as unknown as BlurTargetRef;
  const { loaded } = useSettings();
  const { asleep, poke, wake } = useIdleScreensaver();

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => {});
  }, [loaded]);

  return (
    <View
      style={styles.root}
      onStartShouldSetResponderCapture={() => {
        poke();
        return false;
      }}>
      {/* Everything glass blurs this: keep it the only child of the blur target. */}
      <BlurTargetView ref={target} style={StyleSheet.absoluteFill}>
        <Background />
      </BlurTargetView>
      <BlurTargetContext.Provider value={target}>
        <SheetHost>
          <AppShell />
        </SheetHost>
        <Screensaver visible={asleep} onWake={wake} />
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
  root: { flex: 1, backgroundColor: '#0d0d12' },
});
