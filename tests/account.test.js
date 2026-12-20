import assert from 'node:assert/strict';
import { deviceKind, fromProfile, toProfile } from '../src/account/profile.ts';
import { defaultSettings } from '../src/state/settings.tsx';
import { credentialsProblem, friendlyAuthError, gate, isEmail, linkFromRow, linkKey, rowFromLink, settingsFromLink } from '../src/account/logic.ts';

const base = { accountsOn: true, authLoading: false, signedIn: false, settingsLoaded: true, onboarded: false, demoMode: false };

test('without Supabase keys the app behaves as before', () => {
  assert.equal(gate({ ...base, accountsOn: false }), 'linkHome');
  assert.equal(gate({ ...base, accountsOn: false, onboarded: true }), 'app');
});
test('accounts on: sign in first, then link Home Assistant, then the app', () => {
  assert.equal(gate(base), 'signIn');
  assert.equal(gate({ ...base, onboarded: true }), 'signIn');
  assert.equal(gate({ ...base, signedIn: true }), 'linkHome');
  assert.equal(gate({ ...base, signedIn: true, onboarded: true }), 'app');
});
test('the demo house never needs an account', () => {
  assert.equal(gate({ ...base, demoMode: true, onboarded: true }), 'app');
});
test('waits for saved settings and the saved session', () => {
  assert.equal(gate({ ...base, settingsLoaded: false }), 'loading');
  assert.equal(gate({ ...base, authLoading: true }), 'loading');
});

test('email and password checks', () => {
  assert.ok(isEmail(' adam@example.com '));
  assert.ok(!isEmail('adam@'));
  assert.match(credentialsProblem('nope', 'x', false), /email/);
  assert.match(credentialsProblem('a@b.co', '', false), /password/);
  assert.match(credentialsProblem('a@b.co', 'short', true), /8 characters/);
  assert.equal(credentialsProblem('a@b.co', 'short', false), null);
});

test('Supabase errors read as plain language', () => {
  assert.match(friendlyAuthError('Invalid login credentials'), /don't match/);
  assert.match(friendlyAuthError('Email not confirmed'), /Confirm your email/);
  assert.match(friendlyAuthError('TypeError: Failed to fetch'), /internet/);
  assert.equal(friendlyAuthError('Something specific'), 'Something specific');
});

test('the token is only stored when the owner allows it', () => {
  const link = { haUrl: 'http://192.168.1.50:8123', haRemoteUrl: '', haToken: 'secret', keepToken: true };
  assert.equal(rowFromLink('u1', link).ha_token, 'secret');
  assert.equal(rowFromLink('u1', { ...link, keepToken: false }).ha_token, null);
  assert.equal(rowFromLink('u1', link).ha_remote_url, null);
  assert.deepEqual(linkFromRow(rowFromLink('u1', link)), link);
  assert.equal(linkFromRow(null), null);
});

test("an account without a token keeps this device's token for the same server", () => {
  const link = { haUrl: 'http://ha:8123', haRemoteUrl: '', haToken: '', keepToken: false };
  assert.deepEqual(settingsFromLink(link, { haUrl: 'http://ha:8123', haToken: 'local' }), { haUrl: 'http://ha:8123', haRemoteUrl: '', haToken: 'local', demoMode: false, onboarded: true });
  // a different server: ask for its token
  assert.equal(settingsFromLink(link, { haUrl: 'http://other:8123', haToken: 'local' }).onboarded, false);
  assert.equal(settingsFromLink({ ...link, haToken: 'acct', keepToken: true }, { haUrl: '', haToken: '' }).haToken, 'acct');
});

test('token changes only count when the account keeps it', () => {
  const a = { haUrl: 'u', haRemoteUrl: '', haToken: 't1', keepToken: false };
  assert.equal(linkKey(a), linkKey({ ...a, haToken: 't2' }));
  assert.notEqual(linkKey({ ...a, keepToken: true }), linkKey({ ...a, keepToken: true, haToken: 't2' }));
});

describe('profile', () => {
  const phone = { ...defaultSettings, theme: 'dark', fullscreen: false, columns: 4, haToken: 'secret', haUrl: 'http://ha:8123', slideshow: { ...defaultSettings.slideshow, photos: ['file:///p.jpg'], intervalSec: 10 } };

  test('phones are under 600dp on the short side', () => {
    assert.equal(deviceKind(412), 'phone');
    assert.equal(deviceKind(800), 'hub');
  });

  test('the connection and device files never go into the profile', () => {
    const p = toProfile(phone, 'phone', null);
    const all = JSON.stringify(p);
    assert.ok(!all.includes('secret'));
    assert.ok(!all.includes('http://ha:8123'));
    assert.ok(!all.includes('file:///p.jpg'));
    assert.equal(p.shared.theme, 'dark');
    assert.equal(p.phone.fullscreen, false);
    assert.equal(p.shared.fullscreen, undefined);
    assert.equal(p.phone.slideshow.intervalSec, 10);
  });

  test('a phone keeps the hub settings it found and only replaces its own kind', () => {
    const prev = { shared: {}, phone: {}, hub: { fullscreen: true, screensaverMinutes: 5 } };
    const p = toProfile(phone, 'phone', prev);
    assert.deepEqual(p.hub, prev.hub);
  });

  test('a hub takes shared settings and its own kind, not the phone ones', () => {
    const p = toProfile(phone, 'phone', { shared: {}, phone: {}, hub: { fullscreen: true, columns: 8 } });
    const hub = { ...defaultSettings, haToken: 'hub-token', slideshow: { ...defaultSettings.slideshow, photos: ['file:///hub.jpg'] } };
    const patch = fromProfile(p, 'hub', hub);
    assert.equal(patch.theme, 'dark');
    assert.equal(patch.fullscreen, true);
    assert.equal(patch.columns, 8);
    assert.equal(patch.haToken, undefined);
    // a hub without saved hub settings keeps its own device defaults for them
    assert.equal(fromProfile({ ...p, hub: {} }, 'hub', hub).fullscreen, undefined);
  });

  test('photos on this device survive applying the profile', () => {
    const p = toProfile(phone, 'phone', null);
    const other = { ...defaultSettings, slideshow: { ...defaultSettings.slideshow, photos: ['file:///mine.jpg'] } };
    const patch = fromProfile(p, 'phone', other);
    assert.deepEqual(patch.slideshow.photos, ['file:///mine.jpg']);
    assert.equal(patch.slideshow.intervalSec, 10);
  });

  test('a tampered profile cannot set this device\'s connection', () => {
    const patch = fromProfile({ shared: { haUrl: 'http://evil', haToken: 'x', onboarded: true }, phone: {}, hub: {} }, 'phone', defaultSettings);
    assert.deepEqual(patch, {});
  });
});
