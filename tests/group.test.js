import assert from 'node:assert/strict';

import { buttonCommand, buttonIsOn, coverWillOpen, isMoving, parseServiceData } from '../src/widgets/groupActions.ts';

test('toggles lights and switches', () => {
  assert.deepEqual(buttonCommand({ action: 'entity', entityId: 'light.kitchen' }, 'on'), { domain: 'light', service: 'toggle', data: { entity_id: 'light.kitchen' } });
});

test('runs scenes and scripts', () => {
  assert.equal(buttonCommand({ action: 'entity', entityId: 'scene.movie' }, '2026-01-01').service, 'turn_on');
  assert.equal(buttonCommand({ action: 'entity', entityId: 'script.bedtime' }, 'off').service, 'turn_on');
});

test('locks and covers go to the opposite state', () => {
  assert.equal(buttonCommand({ action: 'entity', entityId: 'lock.front' }, 'locked').service, 'unlock');
  assert.equal(buttonCommand({ action: 'entity', entityId: 'lock.front' }, 'unlocked').service, 'lock');
  assert.equal(buttonCommand({ action: 'entity', entityId: 'cover.garage' }, 'closed').service, 'open_cover');
  assert.equal(buttonCommand({ action: 'entity', entityId: 'cover.garage' }, 'open').service, 'close_cover');
});

test('taps wait while a lock or door is moving', () => {
  for (const s of ['opening', 'closing', 'locking', 'unlocking']) assert.equal(isMoving(s), true);
  for (const s of ['open', 'closed', 'locked', 'unlocked', undefined]) assert.equal(isMoving(s), false);
});

test('a jammed lock locks, and a door that cannot say where it is opens', () => {
  assert.equal(buttonCommand({ action: 'entity', entityId: 'lock.front' }, 'jammed').service, 'lock');
  assert.equal(buttonCommand({ action: 'entity', entityId: 'cover.gate' }, 'unknown').service, 'open_cover');
  assert.equal(coverWillOpen('opening'), false);
});

test('custom service with data and target', () => {
  assert.deepEqual(
    buttonCommand({ action: 'service', service: 'light.turn_on', entityId: 'light.desk', data: '{"brightness_pct": 40}' }, undefined),
    { domain: 'light', service: 'turn_on', data: { brightness_pct: 40, entity_id: 'light.desk' } },
  );
  assert.equal(buttonCommand({ action: 'service', service: 'nonsense' }, undefined), null);
  assert.equal(buttonCommand({ action: 'service', service: 'light.turn_on', data: '{bad' }, undefined), null);
});

test('service data must be a JSON object', () => {
  assert.equal(parseServiceData('').ok, true);
  assert.equal(parseServiceData('[1]').ok, false);
  assert.equal(parseServiceData('{"a":1}').ok, true);
});

test('momentary things never look lit', () => {
  assert.equal(buttonIsOn('scene.movie', '2026-01-01T00:00:00'), false);
  assert.equal(buttonIsOn('light.x', 'on'), true);
  assert.equal(buttonIsOn('lock.front', 'unlocked'), true);
  assert.equal(buttonIsOn('light.x', 'off'), false);
});
