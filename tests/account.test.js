import assert from 'node:assert/strict';
import { deviceKind, fromProfile, toProfile } from '../src/account/profile.ts';
import { defaultSettings } from '../src/state/settings.tsx';
import { friendlyAuthError, gate, profileEmail, readProfileKeys } from '../src/account/logic.ts';
import { authorizeUrl, base64Url, bytesToBase64, parseRedirect } from '../src/ha/auth.ts';
import { tokenDaysLeft, tokenExpiry, tokenExpiryText } from '../src/ha/token.ts';

test('sign in first, then the app', () => {
  assert.equal(gate({ settingsLoaded: false, onboarded: false }), 'loading');
  assert.equal(gate({ settingsLoaded: true, onboarded: false }), 'signIn');
  assert.equal(gate({ settingsLoaded: true, onboarded: true }), 'app');
});

test('profile keys from Home Assistant user data are checked', () => {
  const keys = { id: 'a'.repeat(32), key: 'b'.repeat(64) };
  assert.deepEqual(readProfileKeys(keys), keys);
  assert.equal(readProfileKeys(null), null);
  assert.equal(readProfileKeys({ id: 'short', key: 'b'.repeat(64) }), null);
  assert.equal(readProfileKeys({ id: 'A'.repeat(32), key: 'b'.repeat(64) }), null);
  assert.equal(profileEmail('a'.repeat(32)), `${'a'.repeat(32)}@ha-users.invalid`);
});

test('profile errors read as plain language', () => {
  assert.match(friendlyAuthError('TypeError: Failed to fetch'), /internet/);
  assert.match(friendlyAuthError('Edge Function returned a non-2xx status code'), /isn't set up/);
  assert.match(friendlyAuthError('Invalid login credentials'), /Sign out and in again/);
  assert.equal(friendlyAuthError('Something specific'), 'Something specific');
  assert.match(friendlyAuthError(''), /went wrong/);
});

test('the Home Assistant login page link', () => {
  const u = new URL(authorizeUrl('http://ha.local:8123', { clientId: 'https://x.example/app', redirectUri: 'hausmarks://auth-callback', state: 's1', codeChallenge: 'c' }));
  assert.equal(u.pathname, '/auth/authorize');
  assert.equal(u.searchParams.get('client_id'), 'https://x.example/app');
  assert.equal(u.searchParams.get('redirect_uri'), 'hausmarks://auth-callback');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(!new URL(authorizeUrl('http://h', { clientId: 'c', redirectUri: 'r', state: 's' })).searchParams.has('code_challenge'));
});

test('the code comes back only with our state', () => {
  assert.deepEqual(parseRedirect('hausmarks://auth-callback?code=abc&state=s1', 's1'), { code: 'abc' });
  assert.ok('error' in parseRedirect('hausmarks://auth-callback?code=abc&state=other', 's1'));
  assert.match(parseRedirect('hausmarks://auth-callback?error=access_denied&state=s1', 's1').error, /access_denied/);
});

test('base64 without Buffer', () => {
  assert.equal(bytesToBase64(new Uint8Array([104, 105])), 'aGk=');
  assert.equal(bytesToBase64(new Uint8Array([255, 254, 253])), '//79');
  assert.equal(base64Url('a+b/c=='), 'a-b_c');
});

test('long-lived token expiry', () => {
  const jwt = (payload) => `x.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.y`;
  const now = new Date('2026-12-20T00:00:00Z');
  const t = jwt({ exp: Date.parse('2027-01-01T00:00:00Z') / 1000 });
  assert.equal(tokenExpiry(t).toISOString(), '2027-01-01T00:00:00.000Z');
  assert.equal(tokenDaysLeft(t, now), 12);
  assert.match(tokenExpiryText(t, now), /in 12 days/);
  assert.match(tokenExpiryText(jwt({ exp: Date.parse('2026-12-01T00:00:00Z') / 1000 }), now), /^Expired/);
  assert.equal(tokenExpiry('not-a-jwt'), null);
  assert.equal(tokenExpiryText(jwt({ sub: 'x' }), now), null);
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
