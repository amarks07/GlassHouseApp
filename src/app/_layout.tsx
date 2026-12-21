import { BlurTargetView } from 'expo-blur';
import { useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { Animated, Linking, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AccountProvider } from '@/account/AccountProvider';
import { gate } from '@/account/logic';
import { completeWebSignIn } from '@/ha/auth';
import { ProfileSync } from '@/account/ProfileSync';
import { Background } from '@/components/Background';
import { Spinner } from '@/components/controls';
import { playEntry } from '@/components/Enter';
import { SharedSchedulesProvider } from '@/automation/SharedSchedules';
import { ConfirmProvider } from '@/components/Confirm';
import { BlurTargetContext, type BlurTargetRef } from '@/components/Glass';
import { HomeAssistantProvider } from '@/ha/HomeAssistantProvider';
import { AppShell } from '@/shell/AppShell';
import { Screensaver, useIdleScreensaver } from '@/shell/Screensaver';
import { FeedVisible, useAppActive } from '@/widgets/feedVisibility';
import { SystemEffects } from '@/shell/SystemEffects';
import { GarageAutomationProvider } from '@/automation/useGarageAutomation';
import { RecordToFolderSync } from '@/recordings/useRecordToFolder';
import { UpdateBanner } from '@/update/UpdateBanner';
import { NotificationLinks } from '@/push/NotificationLinks';
import { AlertsEngine, PresenceEngine } from '@/alerts/engines';
import { NotificationsFeed } from '@/alerts/seen';
import { PersonThemeEngine } from '@/people/PersonThemeEngine';
import { Onboarding } from '@/shell/Onboarding';
import { SheetHost } from '@/sheets/SheetHost';
import { DashboardsProvider } from '@/state/dashboards';
import { SettingsProvider, useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});
// web: the Home Assistant sign-in popup lands here and hands its result back
completeWebSignIn();

function Root() {
  const target = useRef(null) as unknown as BlurTargetRef;
  const { loaded, settings } = useSettings();
  const screen = gate({ settingsLoaded: loaded, onboarded: settings.onboarded });

  const p = usePalette();
  const { asleep, poke, wake } = useIdleScreensaver();
  const appActive = useAppActive();
  // a link into the app (e.g. tapping a camera alert) wakes it from the screensaver
  useEffect(() => {
    const sub = Linking.addEventListener('url', () => wake());
    return () => sub.remove();
  }, [wake]);
  // The screensaver hides the whole interface: only the shaded background, clock and status remain.
  const [ui] = useState(() => new Animated.Value(1));
  const wasAsleep = useRef(false);
  const router = useRouter();
  useEffect(() => {
    Animated.timing(ui, {
      toValue: asleep ? 0 : 1,
      duration: asleep ? 500 : 250,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
    // coming back from the screensaver replays the tile entry animation
    if (wasAsleep.current && !asleep) {
      // optionally jump to a chosen screen when waking (Settings → Display & app)
      if (settings.wakeScreen) router.navigate(settings.wakeScreen as never);
      playEntry('rise');
    }
    wasAsleep.current = asleep;
  }, [asleep, ui, router, settings.wakeScreen]);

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
        {screen === 'loading' ? (
          loaded ? (
            <View style={styles.center} accessibilityLabel="Loading">
              <Spinner size="large" />
            </View>
          ) : null
        ) : screen === 'app' ? (
          <>
            <Animated.View style={{ flex: 1, opacity: ui }} pointerEvents={asleep ? 'none' : 'auto'} importantForAccessibility={asleep ? 'no-hide-descendants' : 'auto'}>
              <FeedVisible visible={!asleep && appActive}>
                <ConfirmProvider>
                  <SheetHost>
                    <AppShell />
                    <AlertsEngine />
                    <PresenceEngine />
                    <PersonThemeEngine asleep={asleep} />
                    <UpdateBanner />
                  </SheetHost>
                </ConfirmProvider>
              </FeedVisible>
            </Animated.View>
            <NotificationsFeed />
            <Screensaver visible={asleep} onWake={wake} />
          </>
        ) : (
          <Onboarding />
        )}
      </BlurTargetContext.Provider>
      <SystemEffects />
      <RecordToFolderSync />
      <ProfileSync />
      <NotificationLinks />
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SettingsProvider>
          <HomeAssistantProvider>
            <AccountProvider>
              <SharedSchedulesProvider>
                <GarageAutomationProvider>
                  <DashboardsProvider>
                    <Root />
                  </DashboardsProvider>
                </GarageAutomationProvider>
              </SharedSchedulesProvider>
            </AccountProvider>
          </HomeAssistantProvider>
        </SettingsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
