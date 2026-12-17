import { test } from 'node:test';
import assert from 'node:assert/strict';
import { worksAway, clampRadius, displayName, distanceM, helperName, isGlassHousePhone, remoteProblem, urlsFor } from '../src/presence/presence.ts';

test('names', () => {
  assert.equal(helperName("Adam's"), 'Glass House phone Adam');
  assert.equal(helperName('  '), 'Glass House phone My');
  assert.equal(displayName('Adam'), "Adam's phone");
  assert.equal(displayName(''), 'My phone');
  assert.equal(isGlassHousePhone('input_select.glass_house_phone_adam'), true);
  assert.equal(isGlassHousePhone('input_select.glass_house_security'), false);
});

test('leaving tries the away address first, arriving the home one', () => {
  assert.deepEqual(urlsFor('leave', 'http://192.168.8.228/', 'https://x.duckdns.org'), ['https://x.duckdns.org', 'http://192.168.8.228']);
  assert.deepEqual(urlsFor('arrive', 'http://192.168.8.228', 'https://x.duckdns.org/'), ['http://192.168.8.228', 'https://x.duckdns.org']);
  assert.deepEqual(urlsFor('leave', 'http://192.168.8.228', ''), ['http://192.168.8.228']);
});

test('distance, radius, remote address checks', () => {
  const d = distanceM({ latitude: 41.5868, longitude: -93.625 }, { latitude: 41.5877, longitude: -93.625 });
  assert.ok(d > 95 && d < 105, String(d));
  assert.equal(clampRadius(30), 100);
  assert.equal(clampRadius(5000), 1000);
  assert.equal(remoteProblem('http://x.duckdns.org'), 'Use your https:// address (for example https://yourname.duckdns.org).');
  assert.match(remoteProblem('https://192.168.8.228:8123'), /home-network/);
  assert.equal(remoteProblem('https://x.duckdns.org:8123'), null);
  assert.equal(remoteProblem(''), null);
});

test('main address that already works away from home', () => {
  assert.equal(worksAway('https://ha.hausmarks.com'), true);
  assert.equal(worksAway('https://ha.hausmarks.com:8123/'), true);
  assert.equal(worksAway('http://192.168.8.228'), false);
  assert.equal(worksAway('https://192.168.8.228'), false);
  assert.equal(worksAway('https://homeassistant.local:8123'), false);
  assert.equal(worksAway('http://ha.hausmarks.com'), false);
});
