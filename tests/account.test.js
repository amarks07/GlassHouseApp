import assert from 'node:assert/strict';
import { gate } from '../src/account/gate.ts';
import { authorizeUrl, base64Url, bytesToBase64, parseRedirect } from '../src/ha/auth.ts';
import { tokenDaysLeft, tokenExpiry, tokenExpiryText } from '../src/ha/token.ts';

test('sign in first, then the app', () => {
  assert.equal(gate({ settingsLoaded: false, onboarded: false }), 'loading');
  assert.equal(gate({ settingsLoaded: true, onboarded: false }), 'signIn');
  assert.equal(gate({ settingsLoaded: true, onboarded: true }), 'app');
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
