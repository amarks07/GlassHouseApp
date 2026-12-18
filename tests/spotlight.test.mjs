import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cameraStem, findSpotlight, isSpotlight } from '../src/camera/spotlight.ts';

const ent = (id, name) => ({ entity_id: id, state: 'off', attributes: { friendly_name: name } });

test('camera stems drop stream suffixes', () => {
  assert.equal(cameraStem('camera.front_door_fluent'), 'front_door');
  assert.equal(cameraStem('camera.driveway_snapshots_clear'), 'driveway');
  assert.equal(cameraStem('camera.porch'), 'porch');
});
test('floodlights count, status LEDs do not', () => {
  assert.equal(isSpotlight(ent('light.front_door_floodlight', 'Front Door Floodlight')), true);
  assert.equal(isSpotlight(ent('switch.yard_spotlight')), true);
  assert.equal(isSpotlight(ent('light.front_door_status_led', 'Front Door Status LED')), false);
  assert.equal(isSpotlight(ent('select.front_door_floodlight_mode', 'Floodlight mode')), false);
});
test('found on the same device', () => {
  const entities = {
    'camera.cam_fluent': ent('camera.cam_fluent'),
    'light.garage_floodlight': ent('light.garage_floodlight', 'Garage Floodlight'),
    'light.porch_floodlight': ent('light.porch_floodlight', 'Porch Floodlight'),
  };
  const dev = { 'camera.cam_fluent': 'd1', 'light.garage_floodlight': 'd1', 'light.porch_floodlight': 'd2' };
  assert.equal(findSpotlight('camera.cam_fluent', entities, dev), 'light.garage_floodlight');
});
test('another device\'s light is never borrowed', () => {
  const entities = { 'light.porch_floodlight': ent('light.porch_floodlight') };
  assert.equal(findSpotlight('camera.porch_fluent', entities, { 'camera.porch_fluent': 'd1', 'light.porch_floodlight': 'd2' }), null);
});
test('without device info, matched by name', () => {
  const entities = { 'light.porch_floodlight': ent('light.porch_floodlight'), 'light.yard_floodlight': ent('light.yard_floodlight') };
  assert.equal(findSpotlight('camera.porch_snapshots_fluent', entities, {}), 'light.porch_floodlight');
  assert.equal(findSpotlight('camera.shed_fluent', entities, {}), null);
});
