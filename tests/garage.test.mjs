import assert from 'node:assert/strict';
import { test } from 'node:test';

import { decideGarageAction } from '../src/automation/decide.ts';

const base = { openOnArrive: true, closeOnLeave: true, minAwayMinutes: 5, now: 60 * 60_000 };

test('leaving closes an open door', () => {
  assert.equal(decideGarageAction({ ...base, event: 'leave', doorState: 'open', lastLeftAt: null }).service, 'close_cover');
});

test('leaving leaves a closed door alone', () => {
  assert.equal(decideGarageAction({ ...base, event: 'leave', doorState: 'closed', lastLeftAt: null }).service, null);
});

test('arriving without a prior departure does nothing (fence just registered)', () => {
  assert.equal(decideGarageAction({ ...base, event: 'arrive', doorState: 'closed', lastLeftAt: null }).service, null);
});

test('arriving too soon after leaving does nothing (GPS jitter)', () => {
  assert.equal(decideGarageAction({ ...base, event: 'arrive', doorState: 'closed', lastLeftAt: base.now - 2 * 60_000 }).service, null);
});

test('arriving after being away opens a closed door', () => {
  assert.equal(decideGarageAction({ ...base, event: 'arrive', doorState: 'closed', lastLeftAt: base.now - 30 * 60_000 }).service, 'open_cover');
});

test('arriving never touches a door that is already open', () => {
  assert.equal(decideGarageAction({ ...base, event: 'arrive', doorState: 'open', lastLeftAt: base.now - 30 * 60_000 }).service, null);
});

test('respects the open / close switches', () => {
  assert.equal(decideGarageAction({ ...base, openOnArrive: false, event: 'arrive', doorState: 'closed', lastLeftAt: 0 }).service, null);
  assert.equal(decideGarageAction({ ...base, closeOnLeave: false, event: 'leave', doorState: 'open', lastLeftAt: null }).service, null);
});
