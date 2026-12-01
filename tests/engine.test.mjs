// Run with: npm test  (Node ≥ 22.18 strips TypeScript types natively)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addItem, collides, compact, findFreeSpot, moveItem, reflow, removeItem, resizeItem, rows, scaleLayout, scaleSize } from '../src/layout/engine.ts';

const noOverlap = (items) => {
  for (const a of items) for (const b of items) assert.equal(collides(a, b), false, `${a.id} overlaps ${b.id}`);
};

const base = [
  { id: 'cam', x: 0, y: 0, w: 4, h: 3 },
  { id: 'weather', x: 4, y: 0, w: 2, h: 2 },
  { id: 'scenes', x: 6, y: 0, w: 2, h: 2 },
  { id: 'light', x: 4, y: 2, w: 2, h: 2 },
  { id: 'lock', x: 6, y: 2, w: 2, h: 1 },
];

test('compact floats items up into gaps', () => {
  const out = compact([{ id: 'a', x: 0, y: 5, w: 2, h: 1 }], 8);
  assert.deepEqual(out[0], { id: 'a', x: 0, y: 0, w: 2, h: 1 });
});

test('moving a tile pushes others out of the way without overlaps', () => {
  const out = moveItem(base, 'lock', 4, 0, 8);
  noOverlap(out);
  assert.deepEqual(
    out.find((i) => i.id === 'lock'),
    { id: 'lock', x: 4, y: 0, w: 2, h: 1 },
  );
});

test('moves are clamped to the grid', () => {
  const out = moveItem(base, 'weather', 7, 0, 8);
  const w = out.find((i) => i.id === 'weather');
  assert.equal(w.x + w.w <= 8, true);
  noOverlap(out);
});

test('resize grows a tile and reflows neighbours', () => {
  const out = resizeItem(base, 'light', 4, 2, 8);
  noOverlap(out);
  assert.equal(out.find((i) => i.id === 'light').w, 4);
});

test('remove compacts the rest', () => {
  const out = removeItem(base, 'cam', 8);
  noOverlap(out);
  assert.equal(Math.min(...out.map((i) => i.y)), 0);
});

test('findFreeSpot / addItem place new tiles in the first gap', () => {
  const spot = findFreeSpot(base, 2, 1, 8);
  assert.deepEqual(spot, { x: 0, y: 3 });
  const out = addItem(base, 'new', 2, 1, 8);
  noOverlap(out);
});

test('reflow from 2 to 16 columns keeps every tile, inside the grid, without overlap', () => {
  for (const cols of [2, 4, 8, 16]) {
    const out = reflow(base, cols);
    assert.equal(out.length, base.length);
    noOverlap(out);
    for (const i of out) assert.equal(i.x + i.w <= cols, true);
  }
});

test('reflow honours a custom sizer', () => {
  const out = reflow(base, 2, () => ({ w: 1, h: 1 }));
  assert.equal(rows(out), 3);
});


test('scaling 8 → 16 columns doubles positions and sizes', () => {
  const out = scaleLayout(
    [
      { id: 'a', x: 0, y: 0, w: 4, h: 3 },
      { id: 'b', x: 4, y: 0, w: 4, h: 2 },
    ],
    8,
    16,
  );
  assert.deepEqual(out.find((i) => i.id === 'a'), { id: 'a', x: 0, y: 0, w: 8, h: 6 });
  assert.deepEqual(out.find((i) => i.id === 'b'), { id: 'b', x: 8, y: 0, w: 8, h: 4 });
});

test('scaling 8 → 4 columns halves without overlaps', () => {
  const out = scaleLayout(
    [
      { id: 'a', x: 0, y: 0, w: 2, h: 2 },
      { id: 'b', x: 2, y: 0, w: 1, h: 1 },
      { id: 'c', x: 3, y: 0, w: 1, h: 1 },
    ],
    8,
    4,
  );
  for (const i of out) for (const j of out) if (i.id !== j.id) assert.ok(!(i.x < j.x + j.w && i.x + i.w > j.x && i.y < j.y + j.h && i.y + i.h > j.y), `${i.id} overlaps ${j.id}`);
  assert.ok(out.every((i) => i.x + i.w <= 4));
});

test('size presets scale with the grid', () => {
  assert.deepEqual(scaleSize({ w: 2, h: 2 }, 16), { w: 4, h: 4 });
  assert.deepEqual(scaleSize({ w: 2, h: 1 }, 4), { w: 1, h: 1 });
});
