import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { GlassStyle, ThemeMode } from '@/theme';
import { DEFAULT_COLUMNS, MAX_COLUMNS, MIN_COLUMNS } from '@/layout/engine';
import { loadJSON, saveJSON } from './storage';

export type Orientation = 'auto' | 'landscape' | 'portrait';

export interface Settings {
  /** first-run setup finished (address entered or demo chosen) */
  onboarded: boolean;
  // Home Assistant
  haUrl: string;
  haToken: string;
  demoMode: boolean;
  // Appearance
  theme: ThemeMode;
  backgroundId: string;
  customBackgrounds: string[];
  customBackgroundUri: string | null;
  backgroundBlur: number; // 0–30
  backgroundDim: number; // 0–0.8
  glassStyle: GlassStyle;
  reduceTransparency: boolean;
  // Display & app
  fullscreen: boolean;
  keepAwake: boolean;
  screensaverMinutes: number; // 0 = off
  orientation: Orientation;
  columns: number;
  // Touch
  longPressToEdit: boolean;
  haptics: boolean;
  swipeDashboards: boolean;
  largeTouchTargets: boolean;
  // Garage geofence (phone app)
  garageAutoEnabled: boolean;
  garageAutoEntity: string;
  garageAutoHome: { latitude: number; longitude: number } | null;
  garageAutoRadius: number; // meters
  garageAutoOpen: boolean;
  garageAutoClose: boolean;
  garageAutoMinAway: number; // minutes away before arriving opens the door
  // Calendar
  /** per calendar entity: display name (e.g. a person's name), color, and whether it's shown */
  calendarPrefs: Record<string, { label?: string; color?: string; hidden?: boolean }>;
  calendarWeekStart: 0 | 1;
}

export const defaultSettings: Settings = {
  onboarded: false,
  haUrl: '',
  haToken: '',
  demoMode: false,
  theme: 'system',
  backgroundId: 'aurora',
  customBackgrounds: [],
  customBackgroundUri: null,
  backgroundBlur: 12,
  backgroundDim: 0.2,
  glassStyle: 'regular',
  reduceTransparency: false,
  fullscreen: true,
  keepAwake: true,
  screensaverMinutes: 5,
  orientation: 'auto',
  columns: DEFAULT_COLUMNS,
  longPressToEdit: true,
  haptics: true,
  swipeDashboards: true,
  largeTouchTargets: false,
  garageAutoEnabled: false,
  garageAutoEntity: '',
  garageAutoHome: null,
  garageAutoRadius: 150,
  garageAutoOpen: true,
  garageAutoClose: true,
  garageAutoMinAway: 5,
  calendarPrefs: {},
  calendarWeekStart: 0,
};

/** unchanged since the rename so existing installs keep their settings */
export const SETTINGS_KEY = 'glass-home/settings/v1';
const KEY = SETTINGS_KEY;

interface SettingsContextValue {
  settings: Settings;
  loaded: boolean;
  update: (patch: Partial<Settings>) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    loadJSON(KEY, defaultSettings).then((s) => {
      const columns = Number.isFinite(s.columns) ? Math.round(s.columns) : DEFAULT_COLUMNS;
      setSettings({ ...s, columns: Math.max(MIN_COLUMNS, Math.min(MAX_COLUMNS, columns)) });
      setLoaded(true);
    });
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveJSON(KEY, next);
      return next;
    });
  }, []);

  const value = useMemo(() => ({ settings, loaded, update }), [settings, loaded, update]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
