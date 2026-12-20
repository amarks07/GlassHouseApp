/**
 * Settings shared by the whole home (Supabase table `profiles`, one row per home). Pure, covered
 * by tests/account.test.js.
 *
 * Every setting is kept in one of four places:
 * - shared: the same on every device in the home (schedules, alerts, apps, calendars…)
 * - each person's own (`settings.people`, see src/people/household.ts): their look, touch
 *   preferences and Home dashboard. It travels inside `shared`, one entry per person.
 * - per kind of device: phones and wall hubs keep their own (screensaver, fullscreen, columns,
 *   walk-up chimes…), so a hub stays a hub and a phone stays a phone
 * - this device only: the Home Assistant sign-in itself and things tied to this device (its push
 *   token, its location helper, the garage geofence, photos and pictures stored on it)
 */
import type { Settings } from '@/state/settings';

export type DeviceKind = 'phone' | 'hub';

export function deviceKind(shortestSide: number): DeviceKind {
  return shortestSide < 600 ? 'phone' : 'hub';
}

/** Never leaves this device: each device signs in to Home Assistant itself. */
export const LOCAL_KEYS = [
  'onboarded',
  'haUrl',
  'haToken',
  'haAuth',
  'haRemoteUrl',
  'push',
  'phonePresence',
  'demoMode',
  'defaultsVersion',
  'customBackgrounds',
  'customBackgroundUri',
  // whether this device is the home hub, and who is signed in on it
  'homeHub',
  'accountPersonId',
  // garage by location is set up from one phone, for whoever carries it
  'garageAutoEnabled',
  'garageAutoEntities',
  'garageAutoPerson',
  'garageAutoSynced',
  'garageAutoOpen',
  'garageAutoClose',
  'garageAutoMinAway',
  // whether this device's old schedules were copied up to Home Assistant
  'schedulesShared',
] as const satisfies readonly (keyof Settings)[];

/** One value for phones, one for wall hubs and tablets. */
export const PER_KIND_KEYS = [
  'fullscreen',
  'keepAwake',
  'screensaverMinutes',
  'screensaverStyle',
  'aerial',
  'weatherFx',
  'slideshow',
  'orientation',
  'columns',
  'largeTouchTargets',
  'tabOrder',
  'hiddenTabs',
  'wakeScreen',
  'wakeOnApproach',
  'personThemesEnabled',
  'faceEntity',
  'presenceChime',
  'presenceSource',
  'presenceSensor',
  'presenceSensitivity',
  'chimeForNotifications',
  'chimeForEvents',
  'chimeOnWalkBy',
  'chimeCooldownMin',
  'chimeVolume',
  'quietHours',
  'quietStart',
  'quietEnd',
] as const satisfies readonly (keyof Settings)[];

type Bag = Record<string, unknown>;

export interface ProfileSettings {
  shared: Bag;
  phone: Bag;
  hub: Bag;
}

const local = new Set<string>(LOCAL_KEYS);
const perKind = new Set<string>(PER_KIND_KEYS);

/** Photos added on a device are files on that device: they stay out of the profile. */
function withoutDevicePhotos(v: unknown): unknown {
  if (!v || typeof v !== 'object') return v;
  const { photos: _photos, ...rest } = v as Bag;
  return rest;
}

/** This device's settings folded into the user's profile (other kinds are kept as they were). */
export function toProfile(s: Settings, kind: DeviceKind, prev: ProfileSettings | null): ProfileSettings {
  const shared: Bag = {};
  const mine: Bag = {};
  for (const [k, v] of Object.entries(s)) {
    if (local.has(k) || v === undefined) continue;
    if (perKind.has(k)) mine[k] = k === 'slideshow' ? withoutDevicePhotos(v) : v;
    else shared[k] = v;
  }
  return {
    shared,
    phone: kind === 'phone' ? mine : (prev?.phone ?? {}),
    hub: kind === 'hub' ? mine : (prev?.hub ?? {}),
  };
}

/**
 * The settings a device takes from the profile. Keys the profile doesn't have keep their
 * current value; this device's own (LOCAL_KEYS) are never touched.
 */
export function fromProfile(p: ProfileSettings, kind: DeviceKind, current: Settings): Partial<Settings> {
  const patch: Bag = {};
  const take = (bag: Bag | undefined, allowed: (k: string) => boolean) => {
    for (const [k, v] of Object.entries(bag ?? {})) if (allowed(k) && !local.has(k)) patch[k] = v;
  };
  take(p.shared, (k) => !perKind.has(k));
  take(p[kind], (k) => perKind.has(k));
  if (patch.slideshow && typeof patch.slideshow === 'object') {
    patch.slideshow = { ...current.slideshow, ...(patch.slideshow as Bag), photos: current.slideshow.photos };
  }
  if (patch.aerial && typeof patch.aerial === 'object') patch.aerial = { ...current.aerial, ...(patch.aerial as Bag) };
  return patch as Partial<Settings>;
}

/** JSON with object keys sorted, so the same settings always read the same. */
export function stableJson(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Bag).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x,
  );
}

/** Stable text for "did anything change since the last upload?". */
export function profileKey(settings: ProfileSettings, dashboards: unknown): string {
  return stableJson([settings, dashboards]);
}
