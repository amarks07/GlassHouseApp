/// <reference types="jest" />
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import { defaultSettings, SETTINGS_KEY } from '@/state/settings';
import { APP_DIR, go, setScreen, settle } from '../utils/app';
import { withFakeHa } from '../utils/connected';
import { sb } from '../utils/fakeSupabase';

jest.mock('home-assistant-js-websocket', () => require('../utils/fakeHa').wsModule);
jest.mock('@/account/supabase', () => require('../utils/fakeSupabase').supabaseModule);
withFakeHa();
jest.setTimeout(60000);

beforeEach(() => sb.reset());

async function open(settings: Record<string, unknown> = {}) {
  setScreen('phone');
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...defaultSettings, defaultsVersion: 99, ...settings }));
  await renderRouter(APP_DIR, { initialUrl: '/' });
}

async function press(name: string | RegExp) {
  // the last match: segmented tabs above can share a submit button's name
  const all = await screen.findAllByRole('button', { name });
  const el = all[all.length - 1];
  await act(async () => {
    fireEvent.press(el);
  });
  await settle(400);
}

async function type(label: string, text: string) {
  await act(async () => {
    fireEvent.changeText(screen.getByLabelText(label), text);
  });
}

async function signIn(email = 'pat@example.com', password = 'correct-horse') {
  await screen.findByText('Sign in to Haus Marks');
  await type('Email', email);
  await type('Password', password);
  await press(/^Sign in$/);
}

test('sign in, then link Home Assistant and see whose token it is', async () => {
  await open();
  expect(screen.queryByText(/demo house/)).toBeNull();
  await signIn('pat@example.com', 'wrong-password');
  expect(await screen.findByText(/don't match an account/)).toBeTruthy();

  await signIn();
  expect(await screen.findByText('Link your Home Assistant')).toBeTruthy();
  await type('Home Assistant address', 'http://ha.local:8123');
  await type('Access token', 'test-token');
  await press('Connect');
  expect(await screen.findByText('Pat Owner')).toBeTruthy();
  expect(screen.getByText(/Owner · ha.local:8123/)).toBeTruthy();
  await press('Continue as Pat Owner');
  expect(await screen.findByRole('tab', { name: 'Home' }, { timeout: 5000 })).toBeTruthy();

  // the connection and the settings are saved to the account
  await settle(2000);
  await waitFor(() => expect(sb.tables.ha_homes[0]).toMatchObject({ user_id: 'user-1', ha_url: 'http://ha.local:8123', ha_token: 'test-token' }));
  await waitFor(() => expect(sb.tables.profiles[0]?.settings).toBeTruthy());
  expect(JSON.stringify(sb.tables.profiles[0])).not.toContain('test-token');
});

test("a new device takes the account's home and settings at sign-in", async () => {
  sb.tables.ha_homes.push({ user_id: 'user-1', ha_url: 'http://ha.local:8123', ha_remote_url: null, ha_token: 'test-token', keep_token: true });
  sb.tables.profiles.push({ user_id: 'user-1', settings: { shared: { theme: 'dark' }, phone: { largeTouchTargets: true }, hub: {} }, dashboards: null, updated_at: '2026-12-20T00:00:00Z' });
  await open();
  await signIn();
  expect(await screen.findByRole('tab', { name: 'Home' }, { timeout: 5000 })).toBeTruthy();
  await settle(500);
  const saved = JSON.parse((await AsyncStorage.getItem(SETTINGS_KEY)) ?? '{}');
  expect(saved).toMatchObject({ haUrl: 'http://ha.local:8123', haToken: 'test-token', theme: 'dark', largeTouchTargets: true, onboarded: true });
});

test('Settings → Account: change password and sign out back to the sign-in screen', async () => {
  sb.signInAs('pat@example.com');
  sb.tables.ha_homes.push({ user_id: 'user-1', ha_url: 'http://ha.local:8123', ha_remote_url: null, ha_token: 'test-token', keep_token: true });
  await open({ haUrl: 'http://ha.local:8123', haToken: 'test-token', onboarded: true, accountUserId: 'user-1', theme: 'dark' });
  await screen.findByRole('tab', { name: 'Home' }, { timeout: 5000 });
  await go('/settings?section=account');
  expect(await screen.findByText('pat@example.com')).toBeTruthy();

  await type('New password', 'short');
  await press('Change password');
  expect(await screen.findByText(/at least 8/)).toBeTruthy();
  await type('New password', 'a-new-password');
  await press('Change password');
  expect(await screen.findByText('Password changed.')).toBeTruthy();
  expect(sb.users[0].password).toBe('a-new-password');

  // keep the token only on devices
  await act(async () => {
    fireEvent.press(screen.getByRole('switch', { name: 'Keep the access token in my account' }));
  });
  await settle(1000);
  await waitFor(() => expect(sb.tables.ha_homes[0]).toMatchObject({ ha_token: null, keep_token: false }));

  await press('Sign out');
  await press(/^Sign out$/);
  expect(await screen.findByText('Sign in to Haus Marks')).toBeTruthy();
  const saved = JSON.parse((await AsyncStorage.getItem(SETTINGS_KEY)) ?? '{}');
  expect(saved).toMatchObject({ haToken: '', onboarded: false, theme: 'system', accountUserId: null });
});

test('log out of Home Assistant goes back to setup and forgets the server', async () => {
  sb.signInAs('pat@example.com');
  sb.tables.ha_homes.push({ user_id: 'user-1', ha_url: 'http://ha.local:8123', ha_remote_url: null, ha_token: 'test-token', keep_token: true });
  await open({ haUrl: 'http://ha.local:8123', haToken: 'test-token', onboarded: true, accountUserId: 'user-1' });
  await screen.findByRole('tab', { name: 'Home' }, { timeout: 5000 });
  await go('/settings?section=ha');
  expect(await screen.findByText('Signed in to Home Assistant as')).toBeTruthy();
  await press('Log out of Home Assistant');
  await press(/^Log out$/);
  expect(await screen.findByText('Link your Home Assistant')).toBeTruthy();
  await waitFor(() => expect(sb.tables.ha_homes).toHaveLength(0));
});

test('forgot password: sign in with an emailed code', async () => {
  await open();
  await screen.findByText('Sign in to Haus Marks');
  await press('Forgot password? Email me a code');
  await type('Email', 'pat@example.com');
  await press('Email me a code');
  expect(sb.sentCodes).toEqual(['pat@example.com']);
  await type('Sign-in code', '000000');
  await press('Sign in with code');
  expect(await screen.findByText(/has expired/)).toBeTruthy();
  await type('Sign-in code', '123456');
  await press('Sign in with code');
  expect(await screen.findByText('Link your Home Assistant')).toBeTruthy();
});

test('new account that must confirm its email', async () => {
  sb.confirmEmail = true;
  await open();
  await screen.findByText('Sign in to Haus Marks');
  await act(async () => {
    fireEvent.press(screen.getByText('New account'));
  });
  await type('Email', 'new@example.com');
  await type('Password', 'short');
  await press('Create account');
  expect(await screen.findByText(/at least 8 characters/)).toBeTruthy();
  await type('Password', 'long-enough');
  await press('Create account');
  expect(await screen.findByText(/open the link we emailed/)).toBeTruthy();
});

test('offline: the account page says it could not sync', async () => {
  sb.signInAs('pat@example.com');
  sb.offline = true;
  await open({ haUrl: 'http://ha.local:8123', haToken: 'test-token', onboarded: true, accountUserId: 'user-1' });
  await screen.findByRole('tab', { name: 'Home' }, { timeout: 5000 });
  await go('/settings?section=account');
  expect(await screen.findByText(/Couldn't sync/)).toBeTruthy();
});
