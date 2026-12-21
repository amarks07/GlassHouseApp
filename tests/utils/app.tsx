/// <reference types="jest" />
/// <reference types="node" />
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import fs from 'node:fs';
import path from 'node:path';
import { DeviceEventEmitter, Dimensions } from 'react-native';

import { defaultSettings, SETTINGS_KEY, type Settings } from '@/state/settings';

export const APP_DIR = path.join(__dirname, '../../src/app');

/**
 * Loads every screen of the app ahead of the first test. The first time a test file renders the
 * app, Jest compiles (and in CI, instruments for coverage) the whole app, which on a busy CI
 * runner can take most of a minute. Doing that in `beforeAll` keeps it out of the first test's
 * timeout: `beforeAll(warmApp, WARM_APP_TIMEOUT)`.
 */
export function warmApp() {
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []));
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- loading by path is the point
  for (const file of walk(APP_DIR)) require(file);
}
export const WARM_APP_TIMEOUT = 300000;

export const SIZES = {
  phone: { width: 412, height: 915 },
  tablet: { width: 800, height: 1280 },
  wall: { width: 1280, height: 800 },
} as const;
export type Size = keyof typeof SIZES;

/** Resize the (mocked) window and screen. */
export function setScreen(size: Size | { width: number; height: number }) {
  const d = typeof size === 'string' ? SIZES[size] : size;
  const m = { ...d, scale: 2, fontScale: 1 };
  Dimensions.set({ window: m, screen: m });
}

/** Opens the whole app (expo-router) with saved settings, already onboarded into the demo house by default. */
export async function renderApp(opts: { settings?: Partial<Settings>; size?: Size; url?: string } = {}) {
  setScreen(opts.size ?? 'phone');
  const settings: Partial<Settings> = { ...defaultSettings, demoMode: true, onboarded: true, defaultsVersion: 99, ...opts.settings } as Partial<Settings>;
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  const result = await renderRouter(APP_DIR, { initialUrl: opts.url ?? '/' });
  if (settings.onboarded) await screen.findByRole('tab', { name: 'Home' }, { timeout: 5000 });
  return result;
}

/**
 * Fire an event and keep fake time moving until it's handled. Handlers that wait on a timer
 * (the demo house's pretend round-trip, animations) would otherwise never finish.
 */
export async function tap(el: Parameters<typeof fireEvent.press>[0], event: string = 'press', ...args: unknown[]) {
  let done = false;
  const p = (event === 'press' ? fireEvent.press(el) : fireEvent(el, event, ...args)).finally(() => {
    done = true;
  });
  for (let i = 0; i < 200 && !done; i++) {
    jest.advanceTimersByTime(25);
    for (let k = 0; k < 5; k++) await Promise.resolve();
  }
  await p;
}

/** Press a tab and wait for its page (tab changes play a short exit animation first). */
export async function goTab(name: string) {
  await tap(screen.getByRole('tab', { name }));
  await waitFor(() => expect(screen.getByRole('tab', { name, selected: true })).toBeTruthy(), { timeout: 3000 });
}

/**
 * Move time forward and let React settle. expo-router's renderRouter switches Jest to fake
 * timers, so time only passes when a test says so (demo service calls take ~350 ms).
 */
export async function settle(ms = 400) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

afterEach(async () => {
  await AsyncStorage.clear();
});

/** Android hardware Back. */
export async function pressBack() {
  await act(async () => {
    DeviceEventEmitter.emit('hardwareBackPress', {});
  });
  await settle(350);
}

type El = { props: Record<string, unknown>; children?: unknown[]; type?: unknown };
/** Accessible name: the label, or the text inside. */
export function nameOf(el: El): string {
  const label = (el.props.accessibilityLabel ?? el.props['aria-label']) as string | undefined;
  if (label) return label;
  const parts: string[] = [];
  const walk = (n: unknown) => {
    if (typeof n === 'string' || typeof n === 'number') parts.push(String(n));
    else if (n && typeof n === 'object' && 'children' in n) ((n as El).children ?? []).forEach(walk);
  };
  walk(el);
  return parts.join(' ').trim();
}

const ROLES = ['button', 'switch', 'radio', 'checkbox', 'link', 'menuitem', 'tab'] as const;
type Target = { role: (typeof ROLES)[number]; name: string; index: number };

/** Every labelled control on screen (role + accessible name), tabs excluded. */
export function controls(): Target[] {
  const out: Target[] = [];
  for (const role of ROLES) {
    if (role === 'tab') continue;
    const seen = new Map<string, number>();
    for (const el of screen.queryAllByRole(role)) {
      const name = nameOf(el as unknown as El);
      const i = seen.get(name) ?? 0;
      seen.set(name, i + 1);
      out.push({ role, name, index: i });
    }
  }
  return out;
}

export async function pressTarget(t: Target) {
  const matches = screen.queryAllByRole(t.role).filter((el) => nameOf(el as unknown as El) === t.name);
  const el = matches[t.index];
  if (!el) return false;
  await tap(el);
  await settle(450);
  return true;
}

/** Navigate straight to a route. */
export async function go(href: string) {
  await act(async () => {
    router.navigate(href as never);
  });
  await settle(450);
}

/** Tap the screensaver away if it's showing. */
export async function wakeUp() {
  const wake = screen.queryAllByRole('button').find((el) => /^Wake/.test(nameOf(el as unknown as El)));
  if (!wake) return false;
  await tap(wake);
  await settle(600);
  return true;
}

/** A plausible value for a text box, from its label / placeholder. */
export function sampleText(hint: string): string {
  const h = hint.toLowerCase();
  if (/json|manifest|data/.test(h)) return '{"brightness_pct": 50}';
  if (/token|password|code|pin/.test(h)) return '1234';
  if (/url|address|http|link|server|nas|feed|webdav/.test(h)) return 'http://nas.local/photos/';
  if (/minute|second|delay|radius|number|temp|°|degrees|interval|volume|%/.test(h)) return '5';
  if (/service/.test(h)) return 'light.turn_on';
  if (/entity/.test(h)) return 'light.kitchen';
  if (/time|start|end/.test(h)) return '07:30';
  return 'Test';
}

/** Type into every text box on screen (then submit and leave it). */
export async function fillInputs() {
  const inputs = screen.container.queryAll((n) => n.type === 'TextInput');
  for (const el of inputs) {
    if (!el.props.onChangeText && !el.props.onSubmitEditing) continue;
    if (el.props.editable === false) continue;
    const hint = `${el.props.accessibilityLabel ?? ''} ${el.props.placeholder ?? ''}`;
    await tap(el as never, 'changeText', sampleText(hint));
    if (el.props.onSubmitEditing) await tap(el as never, 'submitEditing', { nativeEvent: { text: sampleText(hint) } });
    if (el.props.onBlur) await tap(el as never, 'blur');
  }
}
