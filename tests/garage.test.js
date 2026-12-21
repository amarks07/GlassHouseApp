import assert from 'node:assert/strict';

import { GARAGE_HOME_ID, garageActive, garageAutomation, garageAutomationId, isLegacyGarageId, isPresenceEntity, joinNames, mergeGaragePrefs, normalizePrefs, prefsFromAutomation } from '../src/automation/garageAuto.ts';

const adam = 'input_select.glass_house_phone_adam';
const sam = 'person.sam';
const base = { enabled: true, people: [adam], doors: ['cover.garage_door'], open: true, close: true, closeWhen: 'anyone', minAway: 5 };
const names = { [adam]: "Adam's phone", [sam]: 'Sam' };
const build = (patch = {}) => garageAutomation({ ...base, ...patch }, (id) => names[id] ?? id);
const branch = (a, id) => a.actions[0]?.choose.find((c) => c.conditions[0].id === id);

test('one automation for the whole home, which keeps its settings even when it has nothing to do', () => {
  for (const patch of [{ enabled: false }, { people: [] }, { doors: [] }, { open: false, close: false }]) {
    const a = build(patch);
    assert.equal(a.id, GARAGE_HOME_ID);
    assert.deepEqual(a.triggers, []);
    assert.deepEqual(prefsFromAutomation(a), normalizePrefs({ ...base, ...patch }));
  }
  assert.ok(!garageActive({ ...base, people: [] }));
  assert.ok(garageActive(base));
});

test('watches everyone chosen: each arriving home and leaving home', () => {
  const a = build({ people: [adam, sam] });
  assert.deepEqual(a.triggers, [
    { trigger: 'state', entity_id: [adam, sam], to: 'home', id: 'arrive' },
    { trigger: 'state', entity_id: [adam, sam], from: 'home', id: 'leave' },
  ]);
  assert.equal(a.alias, "Haus Marks: garage for Adam's phone and Sam");
  assert.equal(a.mode, 'queued');
  assert.deepEqual(a.variables.haus_marks_garage.people, [adam, sam]);
});

test('a Home Assistant restart or a dropped phone is not arriving or leaving', () => {
  const cond = build().conditions[0].value_template;
  assert.match(cond, /from_state\.state not in \['unknown', 'unavailable'\]/);
  assert.match(cond, /to_state\.state not in \['unknown', 'unavailable'\]/);
});

test('arriving opens only closed doors, after that person was away long enough', () => {
  const arrive = branch(build({ minAway: 10 }), 'arrive');
  assert.match(arrive.conditions[1].value_template, /trigger\.from_state\.last_changed\)\.total_seconds\(\) >= 600/);
  const { for_each, sequence } = arrive.sequence[0].repeat;
  assert.deepEqual(for_each, base.doors);
  assert.match(sequence[0].value_template, /\["closed","closing"\]/);
  assert.equal(sequence[1].action, 'cover.open_cover');
});

test('leaving closes only open doors: when anyone leaves, or once everyone is gone', () => {
  const anyone = branch(build({ people: [adam, sam] }), 'leave');
  assert.equal(anyone.conditions.length, 1);
  const { sequence } = anyone.sequence[0].repeat;
  assert.match(sequence[0].value_template, /\["open","opening"\]/);
  assert.equal(sequence[1].action, 'cover.close_cover');

  const everyone = branch(build({ people: [adam, sam], closeWhen: 'everyone' }), 'leave');
  assert.equal(everyone.conditions[1].value_template, `{{ expand(["${adam}","${sam}"]) | selectattr('state', 'eq', 'home') | list | length == 0 }}`);
  // with one person there's no one else to wait for
  assert.equal(branch(build({ closeWhen: 'everyone' }), 'leave').conditions.length, 1);
});

test('respects the open / close switches', () => {
  const onlyClose = build({ open: false });
  assert.deepEqual(onlyClose.triggers.map((t) => t.id), ['leave']);
  assert.equal(branch(onlyClose, 'arrive'), undefined);
  assert.deepEqual(build({ close: false }).triggers.map((t) => t.id), ['arrive']);
});

test('reads settings back, including from the older one-person automations', () => {
  assert.equal(prefsFromAutomation({ result: 'ok' }), null);
  assert.equal(prefsFromAutomation(null), null);
  const old = { variables: { haus_marks_garage: { enabled: true, person: sam, doors: ['cover.garage_door', 'cover.garage_door'], open: true, close: false, minAway: 10 } } };
  assert.deepEqual(prefsFromAutomation(old), { enabled: true, people: [sam], doors: ['cover.garage_door'], open: true, close: false, closeWhen: 'anyone', minAway: 10 });
});

test('older per-person automations fold into the home one', () => {
  const a = normalizePrefs({ enabled: true, person: adam, doors: ['cover.left'], open: true, close: true, minAway: 5 });
  const s = normalizePrefs({ enabled: true, person: sam, doors: ['cover.right'], open: true, close: false, minAway: 10 });
  const off = normalizePrefs({ enabled: false, person: 'person.guest', doors: ['cover.shed'], minAway: 2 });
  assert.deepEqual(mergeGaragePrefs(null, [a, s, off]), { enabled: true, people: [adam, sam], doors: ['cover.left', 'cover.right'], open: true, close: true, closeWhen: 'anyone', minAway: 10 });
  // the home's own choices win
  const home = { ...base, people: [adam], close: false, minAway: 2 };
  assert.deepEqual(mergeGaragePrefs(home, [s]), { ...home, people: [adam, sam], doors: ['cover.garage_door', 'cover.right'] });
});

test('ids, names and people', () => {
  assert.equal(garageAutomationId('person.Adam_Marks'), 'glass_house_garage_person_adam_marks');
  assert.ok(isLegacyGarageId('glass_house_garage_person_adam'));
  assert.ok(!isLegacyGarageId(GARAGE_HOME_ID));
  assert.ok(!isLegacyGarageId('glass_house_x'));
  assert.equal(joinNames(['A']), 'A');
  assert.equal(joinNames(['A', 'B', 'C']), 'A, B and C');
  assert.ok(isPresenceEntity('person.adam'));
  assert.ok(isPresenceEntity(adam));
  assert.ok(isPresenceEntity('device_tracker.pixel', { source_type: 'gps' }));
  assert.ok(!isPresenceEntity('device_tracker.router_thing', { source_type: 'router' }));
});
