import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bound, doubleTap, NO_ZOOM, pan, pinch } from '../src/components/zoom.ts';

const W = 400, H = 200;
test('pinch keeps the focal point still and clamps scale', () => {
  const z = pinch(NO_ZOOM, 2, 300, 100, W, H); // focal 100px right of centre
  assert.equal(z.s, 2);
  assert.equal(z.x, -100); // point that was +100 from centre stays at +100: 100*2 + x = 100
  assert.equal(z.y, 0);
  assert.equal(pinch(NO_ZOOM, 20, 200, 100, W, H).s, 5);
  assert.deepEqual(pinch({ s: 2, x: 50, y: 0 }, 0.1, 200, 100, W, H), { s: 1, x: 0, y: 0 });
});
test('pan stays inside the picture', () => {
  assert.deepEqual(pan({ s: 2, x: 0, y: 0 }, 500, -500, W, H), { s: 2, x: 200, y: -100 });
  assert.deepEqual(bound({ s: 1, x: 30, y: 30 }, W, H), { s: 1, x: 0, y: 0 });
});
test('double tap zooms in on the point, then back out', () => {
  const z = doubleTap(NO_ZOOM, 100, 50, W, H);
  assert.equal(z.s, 2.5);
  assert.ok(z.x > 0 && z.y > 0);
  assert.deepEqual(doubleTap(z, 0, 0, W, H), NO_ZOOM);
});
