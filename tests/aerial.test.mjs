import assert from 'node:assert/strict';
import { test } from 'node:test';

import { aerialUrlForPlatform, needsRefresh, parseAerialEntries, untarFile, decodeUtf8 } from '../src/aerial/feed.ts';

/** Minimal ustar writer for the test. */
function tar(files) {
  const blocks = [];
  for (const [name, content] of files) {
    const data = new TextEncoder().encode(content);
    const h = new Uint8Array(512);
    h.set(new TextEncoder().encode(name).slice(0, 100), 0);
    h.set(new TextEncoder().encode(data.length.toString(8).padStart(11, '0') + '\0'), 124);
    h[156] = '0'.charCodeAt(0);
    h.set(new TextEncoder().encode('ustar\0'), 257);
    blocks.push(h);
    const padded = new Uint8Array(Math.ceil(data.length / 512) * 512);
    padded.set(data);
    blocks.push(padded);
  }
  blocks.push(new Uint8Array(1024));
  const out = new Uint8Array(blocks.reduce((n, b) => n + b.length, 0));
  let o = 0;
  for (const b of blocks) {
    out.set(b, o);
    o += b.length;
  }
  return out;
}

const ENTRIES = {
  initialAssetCount: 3,
  assets: [
    { id: 'A1', accessibilityLabel: 'Hawaii', 'url-1080-H264': 'http://sylvan.apple.com/Videos/hawaii.mov', 'url-4K-SDR': 'https://sylvan.apple.com/Videos/hawaii_4k.mov' },
    { id: 'A2', localizedNameKey: 'AerialNameNewYork_Night', 'url-1080-SDR': 'https://sylvan.apple.com/Videos/ny.mov' },
    { id: 'A3', accessibilityLabel: 'No video' },
    { id: 'A1', accessibilityLabel: 'Duplicate', 'url-1080-H264': 'https://x/dup.mov' },
  ],
};

test('pulls entries.json out of Apple’s tar bundle', () => {
  const t = tar([
    ['TVIdleScreenStrings.bundle/en.lproj/Localizable.nocache.strings', 'x'.repeat(700)],
    ['entries.json', JSON.stringify(ENTRIES)],
  ]);
  const file = untarFile(t, (n) => n.endsWith('entries.json'));
  assert.ok(file);
  assert.deepEqual(JSON.parse(decodeUtf8(file)), ENTRIES);
  assert.equal(untarFile(t, (n) => n === 'missing.json'), null);
});

test('parses assets, prefers H.264 1080p, upgrades to https, skips empties and duplicates', () => {
  const v = parseAerialEntries(ENTRIES, '1080');
  assert.deepEqual(v, [
    { id: 'A1', label: 'Hawaii', url: 'https://sylvan.apple.com/Videos/hawaii.mov' },
    { id: 'A2', label: 'New York Night', url: 'https://sylvan.apple.com/Videos/ny.mov' },
  ]);
  assert.equal(parseAerialEntries(ENTRIES, '4k')[0].url, 'https://sylvan.apple.com/Videos/hawaii_4k.mov');
});

test('oldest feed format (list of groups)', () => {
  const v = parseAerialEntries([{ id: 'g', assets: [{ id: 'x', accessibilityLabel: 'London', url: 'http://a1.phobos.apple.com/x.mov' }] }]);
  assert.deepEqual(v, [{ id: 'x', label: 'London', url: 'https://a1.phobos.apple.com/x.mov' }]);
});

test('refresh schedule', () => {
  const day = 24 * 3600 * 1000;
  assert.equal(needsRefresh(undefined, 0, 7), true);
  assert.equal(needsRefresh(0, 6 * day, 7), false);
  assert.equal(needsRefresh(0, 7 * day, 7), true);
  assert.equal(needsRefresh(0, 20 * day, 30), false);
});

test('Android uses http for Apple’s Aerial hosts only (their certificate isn’t trusted there)', () => {
  const u = 'https://sylvan.apple.com/Aerials/resources-16.tar';
  assert.equal(aerialUrlForPlatform(u, 'android'), 'http://sylvan.apple.com/Aerials/resources-16.tar');
  assert.equal(aerialUrlForPlatform(u, 'web'), u);
  assert.equal(aerialUrlForPlatform(u, 'ios'), u);
  assert.equal(aerialUrlForPlatform('https://nas.local/entries.json', 'android'), 'https://nas.local/entries.json');
  assert.equal(aerialUrlForPlatform('https://sylvan.apple.com.evil.com/x', 'android'), 'https://sylvan.apple.com.evil.com/x');
});
