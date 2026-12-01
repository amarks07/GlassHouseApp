import assert from 'node:assert/strict';
import { test } from 'node:test';

import { changedFraction, inQuietHours, ruleFires, toGray } from '../src/alerts/rules.ts';

const r = (to, from) => ({ enabled: true, to, from });

test('event entities fire on any change', () => {
  assert.equal(ruleFires(r('*'), '2026-11-30T10:00:00', '2026-11-30T10:05:00'), true);
  assert.equal(ruleFires(r('*'), 'x', 'x'), false);
});

test('ignores unavailable / unknown and the first state', () => {
  assert.equal(ruleFires(r('*'), 'unavailable', '2026-11-30T10:05:00'), false);
  assert.equal(ruleFires(r('on'), 'off', 'unknown'), false);
  assert.equal(ruleFires(r('on'), undefined, 'on'), false);
});

test('to / from matching is case-insensitive', () => {
  assert.equal(ruleFires(r('Complete', 'running'), 'Running', 'complete'), true);
  assert.equal(ruleFires(r('off', 'on'), 'idle', 'off'), false);
  assert.equal(ruleFires(r('on'), 'off', 'on'), true);
});

test('disabled rules never fire', () => {
  assert.equal(ruleFires({ enabled: false, to: '*' }, 'a', 'b'), false);
});

test('quiet hours across midnight', () => {
  const at = (h) => new Date(2026, 0, 1, h, 0);
  assert.equal(inQuietHours(at(23), 22, 7), true);
  assert.equal(inQuietHours(at(3), 22, 7), true);
  assert.equal(inQuietHours(at(12), 22, 7), false);
  assert.equal(inQuietHours(at(13), 12, 14), true);
  assert.equal(inQuietHours(at(9), 9, 9), false);
});

test('motion: a moving block registers, a brightness shift does not', () => {
  const a = new Uint8Array(100).fill(100);
  const lighter = new Uint8Array(100).fill(140);
  assert.equal(changedFraction(a, lighter), 0);
  const person = new Uint8Array(a);
  for (let i = 0; i < 20; i++) person[i] = 10;
  assert.ok(changedFraction(a, person) >= 0.2);
});

test('rgba to gray', () => {
  assert.deepEqual([...toGray([255, 255, 255, 255, 0, 0, 0, 255])], [255, 0]);
});
