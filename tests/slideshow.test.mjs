import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';

import {
  basicAuth,
  crawl,
  fitWithin,
  isImageName,
  parseHaBrowse,
  parseHtmlIndex,
  parseWebdavListing,
  slideOrder,
} from '../src/slideshow/sources.ts';

const DAV = `<?xml version="1.0" encoding="utf-8"?>
<D:multistatus xmlns:D="DAV:">
  <D:response><D:href>/photo/Family/</D:href><D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop></D:propstat></D:response>
  <D:response><D:href>/photo/Family/Beach%202024/</D:href><D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop></D:propstat></D:response>
  <D:response><D:href>/photo/Family/%40eaDir/</D:href><D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop></D:propstat></D:response>
  <D:response><D:href>/photo/Family/IMG_0001.JPG</D:href><D:propstat><D:prop><D:resourcetype/><D:getcontenttype>image/jpeg</D:getcontenttype></D:prop></D:propstat></D:response>
  <D:response><D:href>/photo/Family/clip.mov</D:href><D:propstat><D:prop><D:resourcetype/><D:getcontenttype>video/quicktime</D:getcontenttype></D:prop></D:propstat></D:response>
  <D:response><D:href>/photo/Family/raw-no-ext</D:href><D:propstat><D:prop><D:resourcetype/><D:getcontenttype>image/png</D:getcontenttype></D:prop></D:propstat></D:response>
</D:multistatus>`;

test('image names', () => {
  assert.ok(isImageName('a.JPG'));
  assert.ok(isImageName('b.heic?x=1'));
  assert.ok(!isImageName('c.mov'));
});

test('webdav listing: images, folders, skips self/hidden/video', () => {
  const l = parseWebdavListing(DAV, 'https://nas.local:5006/photo/Family/');
  assert.deepEqual(l.images, ['https://nas.local:5006/photo/Family/IMG_0001.JPG', 'https://nas.local:5006/photo/Family/raw-no-ext']);
  assert.deepEqual(l.folders, ['https://nas.local:5006/photo/Family/Beach%202024/']);
});

test('webdav listing with lowercase prefix and no trailing slash on base', () => {
  const xml = `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/pics</d:href><d:propstat><d:prop><d:resourcetype><d:collection /></d:resourcetype></d:prop></d:propstat></d:response><d:response><d:href>/dav/pics/a.png</d:href></d:response></d:multistatus>`;
  const l = parseWebdavListing(xml, 'http://nas/dav/pics');
  assert.deepEqual(l, { images: ['http://nas/dav/pics/a.png'], folders: [] });
});

test('html index: only deeper folders and same-origin images', () => {
  const html = `<a href="../">Parent</a><a href="?C=N">sort</a><a href="2023/">2023/</a>
    <a href="/other/">x</a><a href="cat%201.jpg">cat</a><a href="notes.txt">n</a><a href="https://evil.com/x.jpg">e</a>`;
  const l = parseHtmlIndex(html, 'http://nas/photos/');
  assert.deepEqual(l.images, ['http://nas/photos/cat%201.jpg']);
  assert.deepEqual(l.folders, ['http://nas/photos/2023/']);
});

test('home assistant browse result', () => {
  const l = parseHaBrowse({
    title: 'Photos',
    media_content_id: 'media-source://media_source/local/Photos',
    children: [
      { title: 'Trips', media_content_id: 'm/trips', media_class: 'directory', can_expand: true },
      { title: 'a.jpg', media_content_id: 'm/a.jpg', media_class: 'image', media_content_type: 'image/jpeg' },
      { title: 'song.mp3', media_content_id: 'm/s.mp3', media_class: 'music', media_content_type: 'audio/mpeg' },
    ],
  });
  assert.deepEqual(l, { images: ['m/a.jpg'], folders: ['m/trips'] });
});

test('crawl walks subfolders to depth, caps photos, tolerates broken subfolders', async () => {
  const tree = {
    root: { images: ['r1', 'r2'], folders: ['a', 'broken'] },
    a: { images: ['a1', 'a2', 'a3'], folders: ['deep'] },
    deep: { images: ['d1'], folders: [] },
  };
  const list = async (f) => {
    if (!tree[f]) throw new Error('nope');
    return tree[f];
  };
  assert.deepEqual(await crawl('root', list, { depth: 0, max: 99 }), ['r1', 'r2']);
  assert.deepEqual(await crawl('root', list, { depth: 1, max: 99 }), ['r1', 'r2', 'a1', 'a2', 'a3']);
  assert.deepEqual(await crawl('root', list, { depth: 5, max: 4 }), ['r1', 'r2', 'a1', 'a2']);
  await assert.rejects(crawl('missing', list, { depth: 1, max: 9 }));
});

test('slide order: stable shuffle covering every photo', () => {
  assert.deepEqual(slideOrder(4, false), [0, 1, 2, 3]);
  const s = slideOrder(20, true, 7);
  assert.deepEqual(s, slideOrder(20, true, 7));
  assert.deepEqual([...s].sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i));
  assert.notDeepEqual(s, slideOrder(20, false));
});

test('basic auth + fit', () => {
  assert.equal(basicAuth('', ''), undefined);
  assert.equal(basicAuth('adam', 'pässword'), `Basic ${Buffer.from('adam:pässword').toString('base64')}`);
  assert.equal(fitWithin(1000, 800, 2560), null);
  assert.deepEqual(fitWithin(4000, 3000, 2000), { width: 2000, height: 1500 });
  assert.deepEqual(fitWithin(3000, 4000, 2000), { width: 1500, height: 2000 });
});
