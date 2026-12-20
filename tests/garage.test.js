import assert from 'node:assert/strict';

import { garageAutomation, garageAutomationId, garagePerson, isPresenceEntity } from '../src/automation/garageAuto.ts';

const base = { enabled: true, person: 'input_select.glass_house_phone_adam', doors: ['cover.garage_door'], open: true, close: true, minAway: 5 };
const build = (patch = {}) => garageAutomation({ ...base, ...patch }, "Adam's phone");
const branch = (a, id) => a.actions[0].choose.find((c) => c.conditions[0].id === id);

test('nothing to save when off, or missing a person, a door or an action', () => {
  assert.equal(build({ enabled: false }), null);
  assert.equal(build({ person: null }), null);
  assert.equal(build({ doors: [] }), null);
  assert.equal(build({ open: false, close: false }), null);
});

test('watches the person: arriving home and leaving home', () => {
  const a = build();
  assert.equal(a.id, 'glass_house_garage_input_select_glass_house_phone_adam');
  assert.deepEqual(a.triggers, [
    { trigger: 'state', entity_id: [base.person], to: 'home', id: 'arrive' },
    { trigger: 'state', entity_id: [base.person], from: 'home', id: 'leave' },
  ]);
  assert.match(a.alias, /Adam's phone/);
  assert.deepEqual(a.variables.haus_marks_garage, base);
});

test('a Home Assistant restart or a dropped phone is not arriving or leaving', () => {
  const cond = build().conditions[0].value_template;
  assert.match(cond, /from_state\.state not in \['unknown', 'unavailable'\]/);
  assert.match(cond, /to_state\.state not in \['unknown', 'unavailable'\]/);
});

test('arriving opens only closed doors, after being away long enough', () => {
  const arrive = branch(build({ minAway: 10 }), 'arrive');
  assert.match(arrive.conditions[1].value_template, /last_changed\)\.total_seconds\(\) >= 600/);
  const { for_each, sequence } = arrive.sequence[0].repeat;
  assert.deepEqual(for_each, base.doors);
  assert.match(sequence[0].value_template, /\["closed","closing"\]/);
  assert.equal(sequence[1].action, 'cover.open_cover');
});

test('leaving closes only open doors', () => {
  const { sequence } = branch(build(), 'leave').sequence[0].repeat;
  assert.match(sequence[0].value_template, /\["open","opening"\]/);
  assert.equal(sequence[1].action, 'cover.close_cover');
});

test('respects the open / close switches', () => {
  const onlyClose = build({ open: false });
  assert.deepEqual(onlyClose.triggers.map((t) => t.id), ['leave']);
  assert.equal(branch(onlyClose, 'arrive'), undefined);
  const onlyOpen = build({ close: false });
  assert.deepEqual(onlyOpen.triggers.map((t) => t.id), ['arrive']);
});

test('ids and people', () => {
  assert.equal(garageAutomationId('person.Adam_Marks'), 'glass_house_garage_person_adam_marks');
  assert.equal(garagePerson(null, 'input_select.glass_house_phone_adam'), 'input_select.glass_house_phone_adam');
  assert.equal(garagePerson('person.adam', 'input_select.glass_house_phone_adam'), 'person.adam');
  assert.equal(garagePerson(null, null), null);
  assert.ok(isPresenceEntity('person.adam'));
  assert.ok(isPresenceEntity('input_select.glass_house_phone_adam'));
  assert.ok(isPresenceEntity('device_tracker.pixel', { source_type: 'gps' }));
  assert.ok(!isPresenceEntity('device_tracker.router_thing', { source_type: 'router' }));
});
