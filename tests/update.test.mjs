import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFromVersionFile, isNewer, parseVersion, releaseFromGitHub, shortNotes } from '../src/update/version.ts';

test('versions parse with or without v and missing parts', () => {
  assert.deepEqual(parseVersion('v1.2.3'), [1, 2, 3]);
  assert.deepEqual(parseVersion('0.2'), [0, 2, 0]);
  assert.deepEqual(parseVersion('1.0.0-beta.2'), [1, 0, 0]);
  assert.equal(parseVersion('latest'), null);
  assert.equal(parseVersion(undefined), null);
});

test('only a higher version counts as newer', () => {
  assert.equal(isNewer('v0.2.0', '0.1.0'), true);
  assert.equal(isNewer('0.1.10', '0.1.9'), true);
  assert.equal(isNewer('1.0.0', '0.99.99'), true);
  assert.equal(isNewer('0.1.0', '0.1.0'), false);
  assert.equal(isNewer('0.0.9', '0.1.0'), false);
  assert.equal(isNewer('garbage', '0.1.0'), false);
});

const release = {
  tag_name: 'v0.2.0',
  html_url: 'https://github.com/amarks07/GlassHouseApp/releases/tag/v0.2.0',
  draft: false,
  prerelease: false,
  published_at: '2026-12-20T03:00:00Z',
  body: "## What's Changed\n* Update banner by @amarks07 in https://github.com/amarks07/GlassHouseApp/pull/9\n\n**Full Changelog**: https://github.com/x/y/compare/v0.1.0...v0.2.0",
  assets: [
    { name: 'notes.txt', browser_download_url: 'https://example.com/notes.txt' },
    { name: 'haus-marks-v0.2.0.apk', browser_download_url: 'https://example.com/app.apk' },
  ],
};

test('a GitHub release gives the version, APK and short notes', () => {
  const r = releaseFromGitHub(release);
  assert.equal(r.version, '0.2.0');
  assert.equal(r.apkUrl, 'https://example.com/app.apk');
  assert.equal(r.pageUrl, release.html_url);
  assert.equal(r.notes, '• Update banner');
});

test('drafts, prereleases and odd responses are ignored', () => {
  assert.equal(releaseFromGitHub({ ...release, draft: true }), null);
  assert.equal(releaseFromGitHub({ ...release, prerelease: true }), null);
  assert.equal(releaseFromGitHub({ ...release, tag_name: 'nightly' }), null);
  assert.equal(releaseFromGitHub({ message: 'Not Found' }), null);
  assert.equal(releaseFromGitHub(null), null);
  assert.equal(releaseFromGitHub({ ...release, assets: [] }).apkUrl, null);
});

test('long notes are cut with a count', () => {
  const body = Array.from({ length: 9 }, (_, i) => `- item ${i + 1}`).join('\n');
  const notes = shortNotes(body, 3).split('\n');
  assert.deepEqual(notes, ['• item 1', '• item 2', '• item 3', '…and 6 more']);
});

test('web version file', () => {
  assert.deepEqual(buildFromVersionFile({ version: '0.2.0', build: 'abc' }), { version: '0.2.0', build: 'abc' });
  assert.equal(buildFromVersionFile({ version: '0.2.0' }), null);
  assert.equal(buildFromVersionFile('<html>'), null);
});
