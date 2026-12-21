import assert from 'node:assert/strict';

import {
  DEFAULT_SECURITY,
  cameraAutomation,
  cameraStatus,
  findReolinkSwitches,
  modeAction,
  presenceAutomation,
  scheduleGuard,
  selectedSwitches,
  trackedPeople,
 lockAutomation, selectedLocks , DEFAULT_SECURITY as D2 } from '../src/security/automation.ts';
import { toAutomation } from '../src/automation/schedules.ts';


const prefs = (p = {}) => ({ ...DEFAULT_SECURITY, camerasFollow: true, ...p });

test('finds Reolink record / push switches from the registry', () => {
  const found = findReolinkSwitches([], [
    { entity_id: 'switch.front_door_record', platform: 'reolink', translation_key: 'record' },
    { entity_id: 'switch.front_door_push_notifications', platform: 'reolink', translation_key: 'push_notifications' },
    { entity_id: 'switch.front_door_manual_record', platform: 'reolink', translation_key: 'manual_record' },
    { entity_id: 'switch.kettle_record', platform: 'tplink', translation_key: 'record' },
  ]);
  assert.deepEqual(found, [
    { entityId: 'switch.front_door_push_notifications', kind: 'push', camera: 'switch.front_door' },
    { entityId: 'switch.front_door_record', kind: 'record', camera: 'switch.front_door' },
  ]);
});

test('falls back to entity ids without a registry', () => {
  const found = findReolinkSwitches(['switch.drive_record', 'switch.drive_manual_record', 'switch.drive_push_notifications', 'light.x']);
  assert.deepEqual(found.map((f) => f.entityId), ['switch.drive_push_notifications', 'switch.drive_record']);
  assert.deepEqual(selectedSwitches(prefs(), found), ['switch.drive_push_notifications', 'switch.drive_record']);
  assert.deepEqual(selectedSwitches(prefs({ switches: ['switch.drive_record', 'switch.gone'] }), found), ['switch.drive_record']);
});

test('people default to every person', () => {
  assert.deepEqual(trackedPeople(prefs(), ['person.b', 'person.a', 'device_tracker.p']), ['person.a', 'person.b']);
  assert.deepEqual(trackedPeople(prefs({ people: ['device_tracker.p'] }), ['person.a', 'device_tracker.p']), ['device_tracker.p']);
});

test('camera automation follows the mode', () => {
  const a = cameraAutomation(prefs(), 'alarm_control_panel.home', ['switch.a_record'], []);
  assert.equal(a.id, 'glass_house_camera_alerts');
  assert.deepEqual(a.triggers[0], { trigger: 'state', entity_id: ['alarm_control_panel.home'], to: null });
  assert.equal(a.triggers.length, 2);
  const tpl = a.actions[0].choose[0].conditions[0].value_template;
  assert.match(tpl, /armed_away/);
  assert.match(tpl, /triggered/);
  assert.doesNotMatch(tpl, /is_state/);
  assert.deepEqual(a.actions[0].default, [{ action: 'switch.turn_off', target: { entity_id: ['switch.a_record'] } }]);
});

test('camera automation goes quiet while anyone is home', () => {
  const a = cameraAutomation(prefs({ presence: true }), 'input_select.glass_house_security', ['switch.a_record'], ['person.a', 'person.b']);
  assert.deepEqual(a.triggers[1], { trigger: 'state', entity_id: ['person.a', 'person.b'], to: null });
  const tpl = a.actions[0].choose[0].conditions[0].value_template;
  assert.match(tpl, /and not \(states\("input_select.glass_house_security"\) not in \["armed_home","armed_night","triggered"\] and \["person.a","person.b"\] \| select\('is_state', 'home'\)/);
});

test('nothing to save when off or nothing to control', () => {
  assert.equal(cameraAutomation(prefs({ camerasFollow: false }), 'alarm_control_panel.home', ['switch.a'], []), null);
  assert.equal(cameraAutomation(prefs(), 'alarm_control_panel.home', [], []), null);
  assert.equal(presenceAutomation(prefs(), 'alarm_control_panel.home', ['person.a']), null);
  assert.equal(presenceAutomation(prefs({ presence: true, onArrive: 'keep', onLeave: 'keep' }), 'alarm_control_panel.home', ['person.a']), null);
});

test('presence automation arms / disarms', () => {
  const a = presenceAutomation(prefs({ presence: true, leaveDelay: 10, code: '1234' }), 'alarm_control_panel.home', ['person.a']);
  assert.equal(a.triggers[0].id, 'arrive');
  assert.equal(a.triggers[1].id, 'leave');
  assert.deepEqual(a.triggers[1].for, { minutes: 10 });
  const [arrive, leave] = a.actions[0].choose;
  assert.deepEqual(arrive.sequence, [{ action: 'alarm_control_panel.alarm_disarm', target: { entity_id: 'alarm_control_panel.home' }, data: { code: '1234' } }]);
  assert.equal(leave.sequence[0].action, 'alarm_control_panel.alarm_arm_away');
});

test('the helper is set with select_option', () => {
  assert.deepEqual(modeAction('input_select.glass_house_security', 'armed_night'), {
    action: 'input_select.select_option',
    target: { entity_id: 'input_select.glass_house_security' },
    data: { option: 'armed_night' },
  });
});

test('schedules: Away is skipped while someone is home; others always run', () => {
  const guard = scheduleGuard(prefs({ presence: true }), ['person.a']);
  const base = { id: 'x', kind: 'alarm', entityId: 'input_select.glass_house_security', enabled: true, time: '08:30', days: [] };
  const away = toAutomation({ ...base, alarm: { mode: 'armed_away' } }, guard);
  assert.equal(away.conditions.length, 1);
  assert.equal(away.conditions[0].condition, 'template');
  assert.equal(away.actions[0].action, 'input_select.select_option');
  const night = toAutomation({ ...base, alarm: { mode: 'armed_night' } }, guard);
  assert.deepEqual(night.conditions, []);
  assert.equal(scheduleGuard(prefs(), ['person.a']), undefined);
});

test('status on the Security tab', () => {
  const people = [{ id: 'person.a', name: 'Alex', state: 'home' }, { id: 'person.s', name: 'Sam', state: 'not_home' }];
  assert.deepEqual(cameraStatus(prefs({ presence: true }), 'armed_away', people), { on: false, reason: 'Alex is home' });
  assert.deepEqual(cameraStatus(prefs(), 'armed_away', people), { on: true, reason: 'Alarm is Away' });
  assert.deepEqual(cameraStatus(prefs(), 'disarmed', people), { on: false, reason: 'Alarm is Off' });
  assert.deepEqual(cameraStatus(prefs({ presence: true }), 'armed_away', [{ id: 'person.s', name: 'Sam', state: 'not_home' }]), { on: true, reason: 'Everyone is away · Alarm is Away' });
});

test('Night and Home record even with people home (Night is when everyone is home asleep)', () => {
  const people = [{ id: 'person.a', name: 'Alex', state: 'home' }, { id: 'person.s', name: 'Sam', state: 'not_home' }];
  assert.deepEqual(cameraStatus(prefs({ presence: true }), 'armed_night', people), { on: true, reason: 'Alarm is Night' });
  assert.deepEqual(cameraStatus(prefs({ presence: true, alertModes: ['armed_home', 'armed_away'] }), 'armed_home', people), { on: true, reason: 'Alarm is Home' });
  assert.deepEqual(cameraStatus(prefs({ presence: true }), 'triggered', people), { on: true, reason: 'Alarm is triggered' });
  // modes that aren't chosen stay off
  assert.deepEqual(cameraStatus(prefs({ presence: true }), 'armed_home', people), { on: false, reason: 'Alarm is Home' });
});

test('locks: off by default, locks chosen doors when armed into an "on" mode', () => {
  assert.equal(lockAutomation(D2, 'alarm_control_panel.home', ['lock.front']), null);
  const p = { ...D2, lockOnArm: true };
  const a = lockAutomation(p, 'input_select.glass_house_security', ['lock.front', 'lock.back']);
  assert.deepEqual(a.triggers[0].to, ['armed_away', 'armed_night']);
  assert.deepEqual(a.actions[0].target.entity_id, ['lock.front', 'lock.back']);
  assert.equal(lockAutomation(p, 'input_select.glass_house_security', []), null);
  assert.deepEqual(selectedLocks({ ...p, locks: ['lock.back', 'lock.gone'] }, ['lock.front', 'lock.back']), ['lock.back']);
  assert.deepEqual(selectedLocks(p, ['lock.front']), ['lock.front']);
});

import { closeAutomation, selectedDoors } from '../src/security/automation.ts';

test('garage: off by default; closes chosen doors that are open when switched to Away or Night', () => {
  assert.equal(closeAutomation(D2, 'alarm_control_panel.home', ['cover.garage']), null);
  const p = { ...D2, closeOnArm: true };
  const a = closeAutomation(p, 'alarm_control_panel.home', ['cover.garage', 'cover.gate']);
  assert.deepEqual(a.triggers[0].to, ['armed_away', 'armed_night']);
  assert.deepEqual(a.actions[0].repeat.for_each, ['cover.garage', 'cover.gate']);
  // never presses a door that's already closed (a one-button opener would open it)
  assert.match(a.actions[0].repeat.sequence[0].value_template, /not in \['closed', 'closing', 'unavailable', 'unknown'\]/);
  assert.equal(a.actions[0].repeat.sequence[1].action, 'cover.close_cover');
  assert.deepEqual(closeAutomation({ ...p, closeModes: ['armed_night'] }, 'x.y', ['cover.g']).triggers[0].to, ['armed_night']);
  assert.equal(closeAutomation({ ...p, closeModes: [] }, 'x.y', ['cover.g']), null);
  assert.equal(closeAutomation(p, '', ['cover.g']), null);
  assert.deepEqual(selectedDoors({ ...p, closeDoors: ['cover.gate', 'cover.gone'] }, ['cover.garage', 'cover.gate']), ['cover.gate']);
  assert.deepEqual(selectedDoors(p, ['cover.garage']), ['cover.garage']);
});
