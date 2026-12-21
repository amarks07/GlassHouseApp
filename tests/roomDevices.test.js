import assert from 'node:assert/strict';
import { isGarageDoor, isOutlet, powerSensorFor, roomSummary, wattsText } from '../src/ha/roomDevices.ts';

test('outlets: outlet class or plug-like names, switches only', () => {
  assert.equal(isOutlet('switch.coffee', { device_class: 'outlet' }), true);
  assert.equal(isOutlet('switch.x', { friendly_name: 'Freezer Plug' }), true);
  assert.equal(isOutlet('switch.office_socket', {}), true);
  assert.equal(isOutlet('switch.shop_door_relay', { friendly_name: 'Shop Door Relay' }), false);
  assert.equal(isOutlet('sensor.plug_power', { device_class: 'power' }), false);
});
test('garage doors: garage or gate class, or a garage name with no other class', () => {
  assert.equal(isGarageDoor('cover.a', { device_class: 'garage' }), true);
  assert.equal(isGarageDoor('cover.side', { device_class: 'gate' }), true);
  assert.equal(isGarageDoor('cover.garage_door', {}), true);
  assert.equal(isGarageDoor('cover.garage_blind', { device_class: 'blind' }), false);
  assert.equal(isGarageDoor('cover.kitchen_blind', {}), false);
  assert.equal(isGarageDoor('switch.garage', {}), false);
});
test('room summary', () => {
  const z = { lights: 0, lightsOn: 0, garageDoors: 0, garageOpen: 0, outlets: 0, outletsOn: 0, devices: 0 };
  assert.equal(roomSummary({ ...z, lights: 4, lightsOn: 2, garageDoors: 1, garageOpen: 1, devices: 5 }), '2 of 4 lights on · Garage open');
  assert.equal(roomSummary({ ...z, garageDoors: 2, outlets: 1, outletsOn: 1, devices: 3 }), '1 of 1 outlet on · Garage doors closed');
  assert.equal(roomSummary({ ...z, garageDoors: 2, garageOpen: 1, devices: 2 }), '1 of 2 garage doors open');
  assert.equal(roomSummary({ ...z, garageDoors: 1, devices: 1 }), 'Garage closed');
  assert.equal(roomSummary({ ...z, devices: 1 }), '1 device');
});
test('power sensor of a plug and its watts', () => {
  const dev = { 'switch.p': 'd1', 'sensor.p_power': 'd1', 'sensor.p_energy': 'd1', 'sensor.other': 'd2' };
  const cls = { 'sensor.p_power': 'power', 'sensor.p_energy': 'energy', 'sensor.other': 'power' };
  assert.equal(powerSensorFor('switch.p', dev, (s) => cls[s]), 'sensor.p_power');
  assert.equal(powerSensorFor('switch.none', dev, (s) => cls[s]), undefined);
  assert.equal(wattsText(true, { state: '45.6', attributes: { unit_of_measurement: 'W' } }), ' · 46 W');
  assert.equal(wattsText(false, { state: '45.6', attributes: {} }), '');
  assert.equal(wattsText(true, { state: 'unavailable', attributes: {} }), '');
});
