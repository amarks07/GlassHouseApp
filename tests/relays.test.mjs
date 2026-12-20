import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  actions,
  blankConfig,
  defaultClosedState,
  doorState,
  isBlind,
  parseOptions,
  partsOf,
  problems,
  pulse,
  stateTemplate,
  templateOptions,
} from '../src/relays/relayDoor.ts';

const garage = (p = {}) => ({ ...blankConfig(), name: 'Shop door', relay: 'switch.shop_relay', sensor: 'binary_sensor.shop_contact', ...p });
const states = (map) => (id) => map[id];

test('a pulse holds a switch on briefly; buttons and scripts are pressed', () => {
  assert.deepEqual(pulse('switch.r', 500), [
    { action: 'switch.turn_on', target: { entity_id: 'switch.r' } },
    { delay: { milliseconds: 500 } },
    { action: 'switch.turn_off', target: { entity_id: 'switch.r' } },
  ]);
  assert.deepEqual(pulse('button.r', 500), [{ action: 'button.press', target: { entity_id: 'button.r' } }]);
  assert.deepEqual(pulse('input_button.r', 500), [{ action: 'input_button.press', target: { entity_id: 'input_button.r' } }]);
  assert.deepEqual(pulse('script.r', 500), [{ action: 'script.turn_on', target: { entity_id: 'script.r' } }]);
});

test('one-button doors only press when the sensor agrees, so they never reverse', () => {
  const a = actions(garage());
  assert.deepEqual(a.open_cover[0], { condition: 'template', value_template: '{{ states("binary_sensor.shop_contact") == "off" }}' });
  assert.equal(a.close_cover[0].condition, 'template');
  assert.match(a.close_cover[0].value_template, /not in \["off", "unavailable", "unknown"\]/);
  assert.equal(a.stop_cover, undefined);
});

test('open + close relays each get their own press, and stop when given', () => {
  const a = actions(garage({ mode: 'pair', closeRelay: 'switch.close', stopRelay: 'button.stop' }));
  assert.equal(a.open_cover[0].target.entity_id, 'switch.shop_relay');
  assert.equal(a.close_cover[0].target.entity_id, 'switch.close');
  assert.deepEqual(a.stop_cover, [{ action: 'button.press', target: { entity_id: 'button.stop' } }]);
});

test('held-open doors turn the relay on and off', () => {
  const a = actions(garage({ mode: 'hold', relay: 'light.strike' }));
  assert.deepEqual(a.open_cover, [{ action: 'light.turn_on', target: { entity_id: 'light.strike' } }]);
  assert.deepEqual(a.close_cover, [{ action: 'light.turn_off', target: { entity_id: 'light.strike' } }]);
});

test('door state follows the sensor', () => {
  const c = garage();
  assert.equal(doorState(c, states({ 'binary_sensor.shop_contact': { state: 'off' } })), 'closed');
  assert.equal(doorState(c, states({ 'binary_sensor.shop_contact': { state: 'on' } })), 'open');
  assert.equal(doorState(c, states({ 'binary_sensor.shop_contact': { state: 'unavailable' } })), 'unknown');
  assert.equal(doorState(c, states({})), 'unknown');
  // a reversed sensor
  assert.equal(doorState(garage({ closedState: 'on' }), states({ 'binary_sensor.shop_contact': { state: 'on' } })), 'closed');
});

test('with an open-limit sensor, the last sensor to change says which way it is moving', () => {
  const c = garage({ openSensor: 'binary_sensor.shop_up', openState: 'on' });
  const at = (closed, cAt, open, oAt) =>
    doorState(c, states({ 'binary_sensor.shop_contact': { state: closed, last_changed: cAt }, 'binary_sensor.shop_up': { state: open, last_changed: oAt } }));
  assert.equal(at('off', '2026-01-01T10:00:00Z', 'off', '2026-01-01T09:00:00Z'), 'closed');
  assert.equal(at('on', '2026-01-01T10:00:05Z', 'off', '2026-01-01T09:00:00Z'), 'opening');
  assert.equal(at('on', '2026-01-01T10:00:05Z', 'on', '2026-01-01T10:00:20Z'), 'open');
  assert.equal(at('on', '2026-01-01T10:00:05Z', 'off', '2026-01-01T11:00:00Z'), 'closing');
  assert.equal(at('on', '2026-01-01T10:00:05Z', 'unavailable', '2026-01-01T11:00:00Z'), 'open');
});

test('held-open doors without a sensor read the relay; one-button doors without one are blind', () => {
  const hold = garage({ mode: 'hold', sensor: '' });
  assert.equal(doorState(hold, states({ 'switch.shop_relay': { state: 'on' } })), 'open');
  assert.equal(doorState(hold, states({ 'switch.shop_relay': { state: 'off' } })), 'closed');
  assert.equal(isBlind(hold), false);
  assert.equal(isBlind(garage({ sensor: '' })), true);
  assert.equal(stateTemplate(garage({ sensor: '' })), undefined);
});

test('state template mirrors doorState and keeps the config for editing', () => {
  const c = garage({ openSensor: 'binary_sensor.shop_up', openState: 'on' });
  const t = stateTemplate(c);
  assert.match(t, /^\{# haus-marks:relay-door \{/);
  assert.match(t, /states\.binary_sensor\.shop_contact\.last_changed > states\.binary_sensor\.shop_up\.last_changed/);
  assert.match(t, /none/);
  const back = parseOptions({ state: t }, 'Shop door');
  assert.deepEqual(back, { ...c, stopRelay: undefined, closeRelay: undefined });
});

test('create options carry the name, kind and device; edits do not', () => {
  const create = templateOptions(garage(), { forCreate: true, deviceId: 'dev1' });
  assert.equal(create.name, 'Shop door');
  assert.equal(create.device_class, 'garage');
  assert.equal(create.device_id, 'dev1');
  assert.ok(create.state);
  const edit = templateOptions(garage(), { forCreate: false });
  assert.equal(edit.name, undefined);
  assert.equal(edit.device_class, undefined);
  assert.equal(templateOptions(garage({ kind: '' }), { forCreate: true }).device_class, undefined);
});

test('sensorless doors keep their config on the open action', () => {
  const c = garage({ sensor: '', mode: 'pair', closeRelay: 'switch.close' });
  const o = templateOptions(c, { forCreate: true });
  assert.equal(o.state, undefined);
  assert.ok(o.open_cover[0].variables);
  const back = parseOptions(o, 'Shop door');
  assert.equal(back.mode, 'pair');
  assert.equal(back.closeRelay, 'switch.close');
  assert.equal(back.sensor, '');
});

test('template covers made elsewhere are ignored', () => {
  assert.equal(parseOptions({ state: '{{ is_state("binary_sensor.x", "on") }}', open_cover: [{ action: 'switch.turn_on' }] }, 'x'), null);
  assert.equal(parseOptions({}, 'x'), null);
});

test('problems explain what is missing', () => {
  assert.deepEqual(problems(garage()), []);
  assert.ok(problems({ ...blankConfig() }).some((p) => /name/.test(p)));
  assert.ok(problems(garage({ mode: 'pair' })).some((p) => /closes/.test(p)));
  assert.ok(problems(garage({ mode: 'pair', closeRelay: 'switch.shop_relay' })).some((p) => /different/.test(p)));
  assert.ok(problems(garage({ mode: 'hold', relay: 'button.x' })).some((p) => /stays on/.test(p)));
  assert.ok(problems(garage({ relay: 'sensor.x' })).some((p) => /can't be used/.test(p)));
  assert.ok(problems(garage({ openSensor: 'binary_sensor.shop_contact', openState: 'on' })).some((p) => /different sensor/.test(p)));
});

test('sensible closed readings and parts list', () => {
  assert.equal(defaultClosedState('binary_sensor.x'), 'off');
  assert.equal(defaultClosedState('lock.x'), 'locked');
  assert.equal(defaultClosedState('sensor.x', 'Closed'), 'Closed');
  assert.equal(defaultClosedState('sensor.x', '22'), 'closed');
  assert.deepEqual(partsOf(garage()).map((p) => p.role), ['Relay', 'Sensor']);
});
