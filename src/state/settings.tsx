import { Dimensions } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { AlertRule } from '@/alerts/rules';
import type { Schedule } from '@/automation/schedules';
import { DEFAULT_SECURITY, type SecurityPrefs } from '@/security/automation';
import { DEFAULT_RECORDINGS, type RecordingsPrefs } from '@/recordings/prefs';
import { DEFAULT_DETECTIONS, type DetectionPrefs } from '@/security/detections';
import type { PersonProfile } from '@/people/match';
import { personalView, routePatch, type PersonalSettings } from '@/people/household';
import { getChosenPerson, useChosenPerson } from '@/people/active';
import type { ClimatePrefs } from '@/widgets/climate';
import type { InstalledApp } from '@/apps/manifest';
import type { HaOAuth } from '@/ha/auth';
import type { GlassStyle, ThemeMode } from '@/theme';
import { DEFAULT_COLUMNS, MAX_COLUMNS, MIN_COLUMNS } from '@/layout/engine';
import { demoHouseAvailable } from './flags';
import { loadJSON, saveJSON } from './storage';

export interface AerialSettings {
  /** how often to check Apple's catalog for new videos */
  refreshDays: 7 | 30;
  quality: '1080' | '4k';
  showLabels: boolean;
  /** keep watched videos on the device so they don't stream again */
  cacheVideos: boolean;
  /** optional mirror of entries.json (or a resources .tar), e.g. on your NAS */
  feedUrl: string;
}

export const defaultAerial: AerialSettings = { refreshDays: 7, quality: '1080', showLabels: true, cacheVideos: true, feedUrl: '' };

export type SlideshowSource = 'device' | 'ha' | 'nas';

export interface SlideshowSettings {
  source: SlideshowSource;
  /** photos added from this device (copied into app storage; data URLs on web) */
  photos: string[];
  /** Home Assistant media folder (media-source://…) — how a NAS mounted in HA is reached */
  haFolder: string;
  haFolderTitle: string;
  /** direct NAS link: a WebDAV folder or a web directory listing */
  nasUrl: string;
  nasUser: string;
  nasPassword: string;
  includeSubfolders: boolean;
  intervalSec: number;
  shuffle: boolean;
  fit: 'cover' | 'contain';
  /** time, weather and door status over the photos */
  showClock: boolean;
}

export const defaultSlideshow: SlideshowSettings = {
  source: 'device',
  photos: [],
  haFolder: '',
  haFolderTitle: '',
  nasUrl: '',
  nasUser: '',
  nasPassword: '',
  includeSubfolders: true,
  intervalSec: 30,
  shuffle: true,
  fit: 'cover',
  showClock: true,
};

export type Orientation = 'auto' | 'landscape' | 'portrait';

export interface Settings {
  /** first-run setup finished (address entered or demo chosen) */
  onboarded: boolean;
  // Home Assistant
  haUrl: string;
  /** a long-lived access token (the advanced way in); '' when signed in through Home Assistant */
  haToken: string;
  /** signed in through Home Assistant's login page (src/ha/auth.ts); stays on this device */
  haAuth: HaOAuth | null;
  /** address that works away from home (https, e.g. DuckDNS); used for phone presence */
  haRemoteUrl: string;
  /** this phone reports home / away to Home Assistant itself (Security → phone locations) */
  /** Haus Marks' own push notifications on this device (push/push.ts) */
  push: {
    enabled: boolean;
    /** input_text.haus_marks_push_<device>, holding this device's push token */
    entityId: string | null;
  };
  phonePresence: {
    enabled: boolean;
    /** input_select.glass_house_phone_<name> */
    entityId: string | null;
    owner: string;
    home: { latitude: number; longitude: number } | null;
    radius: number;
  };
  demoMode: boolean;
  // Appearance
  theme: ThemeMode;
  backgroundId: string;
  customBackgrounds: string[];
  customBackgroundUri: string | null;
  backgroundBlur: number; // 0–30
  backgroundDim: number; // 0–0.8
  glassStyle: GlassStyle;
  /** "minimized": a thin, even white edge, flatter sheen and lighter shadows instead of the liquid edge */
  minimizedGlass: boolean;
  reduceTransparency: boolean;
  // Display & app
  fullscreen: boolean;
  keepAwake: boolean;
  /** which round of device defaults this install has had (see SettingsProvider) */
  defaultsVersion?: number;
  screensaverMinutes: number; // 0 = off
  /** clock = shaded wallpaper with the time; photos = your own pictures as a slideshow */
  screensaverStyle: 'clock' | 'photos' | 'aerial';
  aerial: AerialSettings;
  /** animated precipitation behind the screensaver: off, match the current weather, or one effect */
  weatherFx: 'off' | 'auto' | 'rain' | 'snow' | 'storm';
  slideshow: SlideshowSettings;
  orientation: Orientation;
  columns: number;
  // Touch
  longPressToEdit: boolean;
  haptics: boolean;
  swipeDashboards: boolean;
  largeTouchTargets: boolean;
  // Garage by location: saved to Home Assistant as an automation (src/automation/garageAuto.ts)
  garageAutoEnabled: boolean;
  /** the garage doors it controls — chosen by the user, never assumed */
  garageAutoEntities: string[];
  /** whose comings and goings (person / tracker / Haus Marks phone); null = this phone's own entity */
  garageAutoPerson: string | null;
  /** what was last saved to Home Assistant from this device */
  garageAutoSynced?: { id: string | null; sig: string; error?: string };
  garageAutoOpen: boolean;
  garageAutoClose: boolean;
  garageAutoMinAway: number; // minutes away before arriving opens the door
  // Calendar
  /** per calendar entity: display name (e.g. a person's name), color, and whether it's shown */
  calendarPrefs: Record<string, { label?: string; color?: string; hidden?: boolean }>;
  calendarWeekStart: 0 | 1;
  // Navigation
  /** tab hrefs in the order shown; tabs missing from the list go at the end */
  tabOrder: string[];
  /** tab hrefs that are hidden (Settings can't be hidden) */
  hiddenTabs: string[];
  /** camera entity ids in the order shown on the Cameras tab; new cameras go at the end */
  cameraOrder: string[];
  /** camera tiles play live video (instead of refreshing snapshots) while on screen */
  liveCameras: boolean;
  // Pop-ups & alerts (doorbell → camera, appliance finished → alert, …)
  alertRules: AlertRule[];
  /** alarm + thermostat schedules (mirrored to Home Assistant automations) */
  schedules: Schedule[];
  /** this device's schedules were copied up to Home Assistant, which now holds the shared list */
  schedulesShared?: boolean;
  /** cameras follow the security mode / phone locations (mirrored to Home Assistant automations) */
  security: SecurityPrefs;
  /** what was last saved to Home Assistant for `security` (to notice when it needs saving again) */
  securitySynced?: string;
  /** where camera recordings come from (Settings → Display & app → Recordings) */
  recordings: RecordingsPrefs;
  /** "save recordings to the folder" automations last saved to Home Assistant (src/recordings/toFolder.ts) */
  recordToFolderSynced?: { ids: string[]; sig: string; error?: string };
  /** camera detection push notifications (Security tab) */
  detections: DetectionPrefs;
  /** detection automation ids last saved to Home Assistant (to remove ones no longer wanted) */
  detectionIds?: string[];
  /** per thermostat: which modes / fan speeds / presets it offers in the app */
  climatePrefs: Record<string, ClimatePrefs>;
  // People: switch the look when Home Assistant's face recognition sees someone at the hub
  personThemesEnabled: boolean;
  /** sensor / image_processing entity that reports who was recognized */
  faceEntity: string;
  /** looks saved before accounts ("Themes by person"), waiting to be linked to an account */
  personThemes: PersonProfile[];
  /** each person's own look, touch preferences and Home dashboard, by Home Assistant user id */
  people: Record<string, PersonalSettings>;
  /** this device is the home's shared hub: everyone appears, with a person switcher and face recognition */
  homeHub: boolean;
  /** the Home Assistant user signed in on this device (whose settings it shows) */
  accountPersonId: string | null;
  /** wake from the screensaver as soon as someone walks up (no tap needed) */
  wakeOnApproach: boolean;
  // Presence chime (hub): chime when someone walks up and there's something unseen
  presenceChime: boolean;
  presenceSource: 'camera' | 'sensor';
  presenceSensor: string;
  presenceSensitivity: 'low' | 'medium' | 'high';
  chimeForNotifications: boolean;
  chimeForEvents: boolean;
  /** chime for anyone walking by, even with nothing waiting (a greeting) */
  chimeOnWalkBy: boolean;
  /** the tab to show when the screen wakes from the screensaver ('' = stay where it was) */
  wakeScreen: string;
  chimeCooldownMin: number;
  chimeVolume: number; // 0–1
  quietHours: boolean;
  quietStart: number; // hour 0–23
  quietEnd: number;
  // Apps
  /** installed external Haus Marks apps */
  externalApps: InstalledApp[];
  /** Home Assistant sidebar panels pinned as tabs (tablets & wall displays) */
  pinnedPanels: { urlPath: string; title: string; icon?: string }[];
}

export const defaultSettings: Settings = {
  onboarded: false,
  haAuth: null,
  haUrl: '',
  haToken: '',
  haRemoteUrl: '',
  push: { enabled: false, entityId: null },
  phonePresence: { enabled: false, entityId: null, owner: '', home: null, radius: 150 },
  demoMode: false,
  theme: 'system',
  backgroundId: 'aurora',
  customBackgrounds: [],
  customBackgroundUri: null,
  backgroundBlur: 12,
  backgroundDim: 0.2,
  glassStyle: 'regular',
  minimizedGlass: false,
  reduceTransparency: false,
  fullscreen: true,
  keepAwake: true,
  screensaverMinutes: 5,
  screensaverStyle: 'clock',
  weatherFx: 'auto',
  slideshow: defaultSlideshow,
  aerial: defaultAerial,
  orientation: 'auto',
  columns: DEFAULT_COLUMNS,
  longPressToEdit: true,
  haptics: true,
  swipeDashboards: true,
  largeTouchTargets: false,
  garageAutoEnabled: false,
  garageAutoEntities: [],
  garageAutoPerson: null,
  garageAutoOpen: true,
  garageAutoClose: true,
  garageAutoMinAway: 5,
  calendarPrefs: {},
  calendarWeekStart: 0,
  tabOrder: [],
  hiddenTabs: [],
  cameraOrder: [],
  liveCameras: true,
  alertRules: [],
  schedules: [],
  security: DEFAULT_SECURITY,
  detections: DEFAULT_DETECTIONS,
  recordings: DEFAULT_RECORDINGS,
  climatePrefs: {},
  personThemesEnabled: false,
  faceEntity: '',
  personThemes: [],
  people: {},
  homeHub: false,
  accountPersonId: null,
  wakeOnApproach: true,
  presenceChime: false,
  presenceSource: 'camera',
  presenceSensor: '',
  presenceSensitivity: 'medium',
  chimeForNotifications: true,
  chimeForEvents: true,
  chimeOnWalkBy: true,
  wakeScreen: '',
  chimeCooldownMin: 30,
  chimeVolume: 0.7,
  quietHours: true,
  quietStart: 22,
  quietEnd: 7,
  externalApps: [],
  pinnedPanels: [],
};

/** unchanged since the rename so existing installs keep their settings */
/**
 * Defaults that fit the device. Tablets and desktops are treated as wall-mounted hubs
 * (fullscreen, never sleep, screensaver when idle); a phone is a personal device, so it
 * keeps its status bar, sleeps normally and has no screensaver.
 */
export function defaultsForDevice(shortestSide: number): Settings {
  const phone = shortestSide < 600;
  return phone
    ? { ...defaultSettings, fullscreen: false, keepAwake: false, screensaverMinutes: 0, homeHub: false, defaultsVersion: DEFAULTS_VERSION }
    : { ...defaultSettings, fullscreen: true, keepAwake: true, screensaverMinutes: 5, homeHub: true, defaultsVersion: DEFAULTS_VERSION };
}

export function deviceDefaults(): Settings {
  const { width, height } = Dimensions.get('screen');
  return defaultsForDevice(Math.min(width, height));
}

const DEFAULTS_VERSION = 3;

export const SETTINGS_KEY = 'glass-home/settings/v1';
const KEY = SETTINGS_KEY;

interface SettingsContextValue {
  /** what this device shows: the home's settings with the active person's own over them */
  settings: Settings;
  loaded: boolean;
  /** change settings; the active person's own (look, touch) go to their entry in `people` */
  update: (patch: Partial<Settings>) => void;
  /** the home's settings as saved, without anyone's own over them (for syncing) */
  raw: Settings;
  /** change the saved settings exactly as given (syncing, sign-out) */
  updateRaw: (patch: Partial<Settings>) => void;
  /** whose settings are showing: the person picked at the hub, else who is signed in */
  activePersonId: string | null;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(deviceDefaults);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    // anything you've saved wins; anything you haven't comes from the device-appropriate defaults
    loadJSON(KEY, deviceDefaults()).then((loadedSettings) => {
      let s = loadedSettings;
      // The demo house is gone from the app (test builds only): a device left in it starts setup.
      if (s.demoMode && !demoHouseAvailable) s = { ...s, demoMode: false, onboarded: !!(s.haUrl && (s.haToken || s.haAuth)) && s.onboarded };
      // Installs from before phones had their own defaults saved fullscreen + keep awake on.
      // Turn those off once on phones; anything you change afterwards is kept.
      if ((s.defaultsVersion ?? 0) < DEFAULTS_VERSION) {
        const { width, height } = Dimensions.get('screen');
        const phone = Math.min(width, height) < 600;
        if ((s.defaultsVersion ?? 0) < 2 && phone) s = { ...s, fullscreen: false, keepAwake: false };
        // v3: apps and tabs share one list, where "show as a tab" is just the tab being hidden or
        // not. Keep what each device showed: apps not shown as tabs, and on phones (which used
        // to keep pinned panels and apps out of the tab bar) every pinned panel and app.
        if ((s.defaultsVersion ?? 0) < 3) {
          const hide = [
            ...(s.externalApps ?? []).filter((a) => !a.showAsTab || phone).map((a) => `/apps/${encodeURIComponent(a.manifest.id)}`),
            ...(phone ? (s.pinnedPanels ?? []).map((x) => `/panel/${encodeURIComponent(x.urlPath)}`) : []),
          ];
          s = { ...s, hiddenTabs: [...new Set([...(s.hiddenTabs ?? []), ...hide])], externalApps: (s.externalApps ?? []).map((a) => ({ ...a, showAsTab: true })) };
        }
        s = { ...s, defaultsVersion: DEFAULTS_VERSION };
        saveJSON(KEY, s);
      }
      const columns = Number.isFinite(s.columns) ? Math.round(s.columns) : DEFAULT_COLUMNS;
      setSettings({
        ...s,
        columns: Math.max(MIN_COLUMNS, Math.min(MAX_COLUMNS, columns)),
        slideshow: { ...defaultSlideshow, ...s.slideshow },
        aerial: { ...defaultAerial, ...s.aerial },
        people: s.people ?? {},
      });
      setLoaded(true);
    });
  }, []);

  const updateRaw = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveJSON(KEY, next);
      return next;
    });
  }, []);
  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const id = (prev.homeHub ? getChosenPerson() : null) ?? prev.accountPersonId;
      const next = routePatch(prev, id, patch);
      saveJSON(KEY, next);
      return next;
    });
  }, []);

  const chosen = useChosenPerson();
  const activePersonId = (settings.homeHub ? chosen : null) ?? settings.accountPersonId;
  const view = useMemo(() => personalView(settings, activePersonId), [settings, activePersonId]);
  const value = useMemo(
    () => ({ settings: view, loaded, update, raw: settings, updateRaw, activePersonId }),
    [view, loaded, update, settings, updateRaw, activePersonId],
  );
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
