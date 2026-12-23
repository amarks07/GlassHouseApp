import assert from 'node:assert/strict';
import { MAX_ROWS, alarmModeRows, carAlarm, homeRows, menuRows, menuTitle, problemRow } from '../src/car/model.ts';

const e = (entity_id, state, attributes = {}) => ({ entity_id, state, attributes });
const home = (list, o = {}) => ({ entities: Object.fromEntries(list.map((x) => [x.entity_id, x])), isPending: () => false, online: true, ...o });
const garage = (state, id = 'cover.garage', name = 'Garage') => e(id, state, { device_class: 'garage', friendly_name: name });
const lock = (state, id = 'lock.front', name = 'Front door') => e(id, state, { friendly_name: name });
const alarm = (state, attributes = {}) => e('alarm_control_panel.home', state, attributes);

test('doors, then the alarm, then locks; blinds and lights stay out', () => {
  const rows = homeRows(home([lock('locked'), alarm('disarmed'), garage('closed'), e('cover.blind', 'open', { device_class: 'blind' }), e('light.x', 'on')]));
  assert.deepEqual(rows.map((r) => [r.title, r.detail]), [['Garage', 'Closed'], ['Alarm', 'Off'], ['Front door', 'Locked']]);
});

test('opening and unlocking ask first; closing and locking do not', () => {
  const [open] = homeRows(home([garage('closed')]));
  assert.equal(open.action.kind, 'ask');
  assert.equal(open.action.choices[0].call.service, 'open_cover');
  assert.equal(open.action.choices[1].call, null);
  const [close] = homeRows(home([garage('open')]));
  assert.deepEqual(close.action, { kind: 'call', call: { domain: 'cover', service: 'close_cover', data: { entity_id: 'cover.garage' } } });
  assert.equal(close.attention, true);
  const [unlock] = homeRows(home([lock('locked')]));
  assert.equal(unlock.action.kind, 'ask');
  assert.equal(unlock.action.choices[0].call.service, 'unlock');
  const [doLock] = homeRows(home([lock('unlocked')]));
  assert.equal(doLock.action.call.service, 'lock');
});

test('devices that do not report their state offer both ways', () => {
  assert.deepEqual(homeRows(home([garage('unknown')]))[0].action.choices.map((c) => c.call.service), ['open_cover', 'close_cover']);
  assert.deepEqual(homeRows(home([lock('unknown')]))[0].action.choices.map((c) => c.call.service), ['lock', 'unlock']);
});

test('nothing to tap while moving, waiting, not responding or offline', () => {
  for (const s of ['opening', 'closing', 'unavailable']) assert.equal(homeRows(home([garage(s)]))[0].action, null);
  const waiting = homeRows(home([garage('open')], { isPending: () => true }))[0];
  assert.deepEqual([waiting.detail, waiting.action], ['Working…', null]);
  const offline = homeRows(home([garage('open'), lock('locked'), alarm('armed_away')], { online: false }));
  assert.deepEqual(offline.map((r) => r.detail), ['Offline · last known: Open', 'Offline · last known: On · Away', 'Offline · last known: Locked']);
  assert.ok(offline.every((r) => r.action === null));
});

test('a state change never changes a title', () => {
  const titles = (g, l, a) => homeRows(home([garage(g), lock(l), alarm(a)])).map((r) => r.title);
  assert.deepEqual(titles('open', 'unlocked', 'armed_home'), titles('closed', 'jammed', 'triggered'));
});

test('big homes still fit: locks group first, then doors', () => {
  const locks = [1, 2, 3, 4].map((n) => lock(n === 1 ? 'unlocked' : 'locked', `lock.l${n}`, `Lock ${n}`));
  const doors = [1, 2, 3].map((n) => garage('closed', `cover.garage_${n}`, `Garage ${n}`));
  const some = homeRows(home([...locks, ...doors, alarm('disarmed')]));
  assert.deepEqual(some.map((r) => r.id), ['cover.garage_1', 'cover.garage_2', 'cover.garage_3', 'alarm_control_panel.home', 'menu:locks']);
  assert.equal(some.at(-1).detail, '1 unlocked');
  const many = [1, 2, 3, 4, 5, 6, 7].map((n) => garage('closed', `cover.garage_${n}`, `Garage ${n}`));
  const all = home([...locks, ...many, alarm('disarmed')]);
  assert.deepEqual(homeRows(all).map((r) => r.id), ['menu:doors', 'alarm_control_panel.home', 'menu:locks']);
  assert.equal(homeRows(all)[0].detail, 'All closed');
  assert.ok(homeRows(all).length <= MAX_ROWS);
  assert.equal(menuRows(all, 'doors').length, 7);
  assert.equal(menuRows(all, 'locks').length, 4);
  assert.equal(menuTitle(all, 'locks'), 'Locks');
});

test('alarm modes: arming is one tap, turning off asks, the saved code is sent only when needed', () => {
  const h = home([alarm('armed_home', { code_format: 'number' })], { alarmCode: '1234' });
  const rows = alarmModeRows(h);
  assert.deepEqual(rows.map((r) => r.title), ['Off', 'Home', 'Away', 'Night']);
  assert.deepEqual([rows[1].detail, rows[1].action], ['On now', null]);
  assert.deepEqual(rows[2].action.call, { domain: 'alarm_control_panel', service: 'alarm_arm_away', data: { entity_id: 'alarm_control_panel.home', code: '1234' } });
  assert.equal(rows[0].action.kind, 'ask');
  assert.equal(rows[0].action.choices[0].call.service, 'alarm_disarm');
  assert.equal(alarmModeRows(home([alarm('disarmed')], { alarmCode: '1234' }))[2].action.call.data.code, undefined);
  assert.deepEqual(alarmModeRows(home([])), []);
});

test('homes without an alarm panel use the Haus Marks security mode', () => {
  const h = home([e('input_select.glass_house_security', 'disarmed')]);
  assert.equal(carAlarm(h.entities).entity_id, 'input_select.glass_house_security');
  assert.equal(homeRows(h)[0].title, 'Security mode');
  assert.equal(menuTitle(h, 'alarm'), 'Security mode');
  assert.deepEqual(alarmModeRows(h)[3].action.call, { domain: 'input_select', service: 'select_option', data: { entity_id: 'input_select.glass_house_security', option: 'armed_night' } });
});

test('empty homes and connection problems say what to do', () => {
  assert.equal(homeRows(home([]))[0].id, 'empty');
  for (const p of ['signed-out', 'rejected', 'home-only', 'unreachable']) assert.equal(problemRow(p, false).action.kind, 'retry');
  assert.deepEqual([problemRow('unreachable', true).detail, problemRow('unreachable', true).action], ['Trying again…', null]);
});
