/// <reference types="jest" />
/**
 * Render any component inside the app's providers (settings, Home Assistant, dashboards,
 * sheets, confirm dialogs) under expo-router, without the tab shell.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { screen } from '@testing-library/react-native';
import { Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { GarageAutomationProvider } from '@/automation/useGarageAutomation';
import { ConfirmProvider } from '@/components/Confirm';
import { HomeAssistantProvider } from '@/ha/HomeAssistantProvider';
import { SheetHost } from '@/sheets/SheetHost';
import { DashboardsProvider } from '@/state/dashboards';
import { defaultSettings, SETTINGS_KEY, SettingsProvider, type Settings } from '@/state/settings';
import { setScreen, settle, type Size } from './app';
import { connectedSettings } from './connected';

function Providers() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SettingsProvider>
          <HomeAssistantProvider>
            <GarageAutomationProvider>
              <DashboardsProvider>
                <ConfirmProvider>
                  <SheetHost>
                    <View style={{ flex: 1 }}>
                      <Slot />
                    </View>
                  </SheetHost>
                </ConfirmProvider>
              </DashboardsProvider>
            </GarageAutomationProvider>
          </HomeAssistantProvider>
        </SettingsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export async function renderInApp(ui: () => ReactElement, opts: { settings?: Partial<Settings>; size?: Size; connected?: boolean } = {}) {
  setScreen(opts.size ?? 'phone');
  const settings = { ...defaultSettings, demoMode: true, onboarded: true, defaultsVersion: 99, ...(opts.connected ? connectedSettings : {}), ...opts.settings };
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  const r = await renderRouter({ _layout: Providers, index: ui }, { initialUrl: '/' });
  await settle(500);
  return { ...r, screen };
}
