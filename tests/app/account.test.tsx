/// <reference types="jest" />
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import { defaultSettings, SETTINGS_KEY } from '@/state/settings';
import { APP_DIR, go, setScreen, settle } from '../utils/app';
import { withFakeHa } from '../utils/connected';
import { ERR_INVALID_AUTH, ha } from '../utils/fakeHa';
import { sb } from '../utils/fakeSupabase';

jest.mock('home-assistant-js-websocket', () => require('../utils/fakeHa').wsModule);
jest.mock('@/account/supabase', () => require('../utils/fakeSupabase').supabaseModule);
jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => new Uint8Array(n).map((_, i) => (i * 37 + 11) % 256),
  digestStringAsync: async () => 'Y2hhbGxlbmdl',
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { BASE64: 'base64' },
}));
const browser = { closed: false, opened: [] as string[] };
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: () => ({ type: 'failed' }),
  // the login page: the user signs in and Home Assistant redirects back with a code
  openAuthSessionAsync: async (url: string, redirect: string) => {
    browser.opened.push(url);
    if (browser.closed) return { type: 'cancel' };
    const state = new URL(url).searchParams.get('state');
    return { type: 'success', url: `${redirect}?code=the-code&state=${state}` };
  },
  openBrowserAsync: jest.fn(),
}));
withFakeHa();
jest.setTimeout(60000);

beforeEach(() => {
  sb.reset();
  browser.closed = false;
  browser.opened = [];
});

const oauth = { clientId: 'https://example.com/app', accessToken: 'oauth-access', refreshToken: 'oauth-refresh', expires: Date.parse('2099-01-01') };
const PROFILE = { id: 'a'.repeat(32), key: 'b'.repeat(64) };

async function open(settings: Record<string, unknown> = {}) {
  setScreen('phone');
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...defaultSettings, defaultsVersion: 99, ...settings }));
  await renderRouter(APP_DIR, { initialUrl: '/' });
}

async function press(name: string | RegExp) {
  // the last match: a confirm dialog's button shares the name of the one that opened it
  const all = await screen.findAllByRole('button', { name });
  await act(async () => {
    fireEvent.press(all[all.length - 1]);
  });
  await settle(400);
}

async function type(label: string, text: string) {
  await act(async () => {
    fireEvent.changeText(screen.getByLabelText(label), text);
  });
}

const saved = async () => JSON.parse((await AsyncStorage.getItem(SETTINGS_KEY)) ?? '{}');

test('sign in with Home Assistant: its login page, then who signed in, then the app', async () => {
  await open();
  await type('Home Assistant address', 'http://ha.local:8123');
  await press('Sign in with Home Assistant');
  expect(browser.opened[0]).toMatch(/^http:\/\/ha\.local:8123\/auth\/authorize\?/);
  expect(browser.opened[0]).toContain('code_challenge=');
  expect(ha.tokenRequests[0]).toMatchObject({ grant_type: 'authorization_code', code: 'the-code' });
  expect(await screen.findByText('Pat Owner')).toBeTruthy();
  await press('Continue as Pat Owner');
  expect(await screen.findByRole('tab', { name: 'Home' }, { timeout: 5000 })).toBeTruthy();
  expect(await saved()).toMatchObject({ haUrl: 'http://ha.local:8123', haToken: '', haAuth: { refreshToken: 'oauth-refresh' }, onboarded: true });

  // no separate account: the profile keys live in Home Assistant's user data
  await settle(2000);
  await waitFor(() => expect(ha.userData.haus_marks_profile).toBeTruthy());
  await waitFor(() => expect(sb.session).toBeTruthy());
  await waitFor(() => expect(sb.tables.profiles[0]?.settings).toBeTruthy());
  expect(JSON.stringify(sb.tables.profiles[0])).not.toContain('oauth-refresh');
});

test('closing the login page leaves you on the sign-in screen', async () => {
  browser.closed = true;
  await open();
  await type('Home Assistant address', 'http://ha.local:8123');
  await press('Sign in with Home Assistant');
  expect(screen.getByText('Welcome to Haus Marks')).toBeTruthy();
  expect(screen.queryByText('Pat Owner')).toBeNull();
});

test('another device signed in as the same Home Assistant user gets their settings', async () => {
  ha.userData.haus_marks_profile = PROFILE;
  sb.users.push({ id: 'user-1', email: `${PROFILE.id}@ha-users.invalid`, password: PROFILE.key });
  sb.tables.profiles.push({ user_id: 'user-1', settings: { shared: { theme: 'dark' }, phone: { largeTouchTargets: true }, hub: {} }, dashboards: null, updated_at: '2026-12-20T00:00:00Z' });
  await open({ haUrl: 'http://ha.local:8123', haAuth: oauth, onboarded: true });
  await screen.findByRole('tab', { name: 'Home' }, { timeout: 5000 });
  await settle(1000);
  await waitFor(async () => expect(await saved()).toMatchObject({ theme: 'dark', largeTouchTargets: true }));
});

test('advanced: a long-lived token still works', async () => {
  await open();
  await press('Advanced: use a long-lived access token');
  await type('Home Assistant address', 'http://ha.local:8123');
  await type('Access token', 'test-token');
  await press('Connect');
  await press('Continue as Pat Owner');
  expect(await screen.findByRole('tab', { name: 'Home' }, { timeout: 5000 })).toBeTruthy();
  expect(await saved()).toMatchObject({ haToken: 'test-token', haAuth: null });
});

test('sign out: revokes the sign-in and goes back to the sign-in screen', async () => {
  await open({ haUrl: 'http://ha.local:8123', haAuth: oauth, onboarded: true, theme: 'dark' });
  await screen.findByRole('tab', { name: 'Home' }, { timeout: 5000 });
  await go('/settings?section=ha');
  expect(await screen.findByText('Signed in as')).toBeTruthy();
  await press('Sign out');
  await press(/^Sign out$/);
  expect(await screen.findByText('Welcome to Haus Marks')).toBeTruthy();
  expect(ha.revoked).toEqual(['oauth-refresh']);
  await settle(500);
  expect(await saved()).toMatchObject({ haUrl: '', haAuth: null, onboarded: false });
});

test('an expired long-lived token asks for a new one', async () => {
  ha.connectError = ERR_INVALID_AUTH;
  await open({ haUrl: 'http://ha.local:8123', haToken: 'old-token', onboarded: true });
  expect(await screen.findByText('Home Assistant needs a new access token', {}, { timeout: 5000 })).toBeTruthy();
  ha.connectError = null;
  await type('New access token', 'new-token');
  await press('Use new token');
  await settle(1000);
  expect(await saved()).toMatchObject({ haToken: 'new-token' });
});

test('a revoked Home Assistant sign-in asks to sign in again', async () => {
  ha.oauthRevoked = true;
  await open({ haUrl: 'http://ha.local:8123', haAuth: oauth, onboarded: true });
  expect(await screen.findByText('Sign in to Home Assistant again', {}, { timeout: 5000 })).toBeTruthy();
  ha.oauthRevoked = false;
  ha.tokenRequests = [];
  await press('Sign in again');
  await settle(1000);
  expect(ha.tokenRequests).toHaveLength(1);
});

test('without the settings service, the app still works and says so', async () => {
  sb.noFunction = true;
  await open({ haUrl: 'http://ha.local:8123', haAuth: oauth, onboarded: true });
  await screen.findByRole('tab', { name: 'Home' }, { timeout: 5000 });
  await go('/settings?section=ha');
  expect(await screen.findByText(/isn't set up yet/)).toBeTruthy();
});
