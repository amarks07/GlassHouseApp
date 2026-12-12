import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAccessoryEntity } from '../src/ha/accessory.ts';

test('config and diagnostic entities are accessories', () => {
  assert.equal(isAccessoryEntity('light.front_door_floodlight', 'config'), true);
  assert.equal(isAccessoryEntity('sensor.wifi', 'diagnostic'), true);
});
test('status LEDs are caught by name when not categorized', () => {
  assert.equal(isAccessoryEntity('light.front_door_status_led', null), true);
  assert.equal(isAccessoryEntity('light.x', null, 'Driveway Status LED'), true);
  assert.equal(isAccessoryEntity('light.porch_ir_lights', null), true);
  assert.equal(isAccessoryEntity('light.switch_led_indicator', null), true);
});
test('real lights stay', () => {
  assert.equal(isAccessoryEntity('light.living_room', null, 'Living Room'), false);
  assert.equal(isAccessoryEntity('light.front_door_floodlight', null, 'Front Door Floodlight'), false);
  assert.equal(isAccessoryEntity('light.led_strip', null, 'LED strip'), false);
});
