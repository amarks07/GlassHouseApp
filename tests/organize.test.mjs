import assert from 'node:assert/strict';
import { test } from 'node:test';

import { defaultOrder, organizeLayout, organizedSize, reorder } from '../src/layout/organize.ts';

const overlaps = (items) => {
  for (const a of items) for (const b of items) if (a.id !== b.id && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) return `${a.id}/${b.id}`;
  return null;
};

const sample = [
  { id: 'lock', type: 'lock' },
  { id: 'cam1', type: 'camera' },
  { id: 'light1', type: 'light' },
  { id: 'weather', type: 'weather' },
  { id: 'cam2', type: 'camera' },
  { id: 'app1', type: 'app' },
  { id: 'app2', type: 'app' },
  { id: 'scenes', type: 'scenes' },
];

test('no overlaps, everything inside the grid, every widget placed', () => {
  for (const cols of [2, 4, 8, 12, 16]) {
    const out = organizeLayout(sample, cols);
    assert.equal(out.length, sample.length);
    assert.equal(overlaps(out), null, `cols ${cols}`);
    assert.ok(out.every((i) => i.x >= 0 && i.x + i.w <= cols), `cols ${cols}`);
  }
});

test('sections: overview first, then cameras, then the rest', () => {
  const out = organizeLayout(sample, 8);
  const at = (id) => out.find((i) => i.id === id);
  assert.ok(at('weather').y <= at('cam1').y);
  assert.ok(at('cam1').y <= at('lock').y);
});

test('high priority widgets are bigger and come first', () => {
  const out = organizeLayout(sample.map((w) => (w.id === 'cam2' ? { ...w, priority: true } : w)), 8);
  const cam2 = out.find((i) => i.id === 'cam2');
  const cam1 = out.find((i) => i.id === 'cam1');
  assert.ok(cam2.w * cam2.h > cam1.w * cam1.h);
  assert.equal(cam2.y, 0);
});

test('a few widgets are centred on a wide grid', () => {
  const out = organizeLayout([{ id: 'a', type: 'camera' }, { id: 'b', type: 'weather' }], 8);
  const left = Math.min(...out.map((i) => i.x));
  const right = Math.max(...out.map((i) => i.x + i.w));
  assert.equal(left, 8 - right);
});

test('sizes scale with the column count', () => {
  assert.deepEqual(organizedSize('camera', false, 16), { w: 4, h: 4 });
  assert.deepEqual(organizedSize('light', false, 2), { w: 1, h: 1 });
});

test('with the screen height known, the block is centred with even margins', () => {
  const out = organizeLayout(sample, 16, { availableRows: 12 });
  const left = Math.min(...out.map((i) => i.x));
  const right = Math.max(...out.map((i) => i.x + i.w));
  assert.ok(Math.abs(left - (16 - right)) <= 1, `${left} vs ${16 - right}`);
  assert.ok(right - left < 16, 'narrower than the screen');
  assert.equal(overlaps(out), null);
});

test('your dragged order wins over sections', () => {
  const order = defaultOrder(sample);
  const moved = reorder(order, 'lock', order[0]);
  assert.equal(moved[0], 'lock');
  const out = organizeLayout(sample, 8, { order: moved });
  const lock = out.find((i) => i.id === 'lock');
  assert.equal(lock.y, 0);
});

test('reorder moves forward after and backward before the target', () => {
  assert.deepEqual(reorder(['a', 'b', 'c', 'd'], 'a', 'c'), ['b', 'c', 'a', 'd']);
  assert.deepEqual(reorder(['a', 'b', 'c', 'd'], 'd', 'b'), ['a', 'd', 'b', 'c']);
});

test('centred by where the tiles actually reach, even when they fill less than the packing width', () => {
  const w = [
    { id: 'wx', type: 'weather' },
    { id: 'sc', type: 'scenes' },
    { id: 'cam', type: 'camera' },
    { id: 'drv', type: 'camera' },
    { id: 'li', type: 'light' },
    { id: 'lock', type: 'lock' },
    { id: 'gar', type: 'cover' },
  ];
  const out = organizeLayout(w, 8, { availableRows: 4 });
  const left = Math.min(...out.map((i) => i.x));
  const right = Math.max(...out.map((i) => i.x + i.w));
  assert.equal(left, 8 - right);
});

test('a size set by resizing in the preview wins over the preset', () => {
  const ws = [
    { id: 'a', type: 'light', size: { w: 4, h: 3 } },
    { id: 'b', type: 'light' },
    { id: 'c', type: 'app', size: { w: 99, h: 1 } },
  ];
  const out = organizeLayout(ws, 8);
  const a = out.find((i) => i.id === 'a');
  assert.equal(a.w, 4);
  assert.equal(a.h, 3);
  assert.equal(out.find((i) => i.id === 'c').w, 8); // clamped to the grid
  assert.equal(out.find((i) => i.id === 'b').w, 2);
});
