import assert from 'node:assert/strict';
import { test } from 'node:test';

import { automationId, describeAction, describeDays, nextRun, parseTime, toAutomation } from '../src/automation/schedules.ts';

test('days and times', () => {
  assert.equal(describeDays([]), 'Every day');
  assert.equal(describeDays([5, 1, 2, 3, 4]), 'Weekdays');
  assert.equal(describeDays([6, 0]), 'Weekends');
  assert.equal(describeDays([1, 3]), 'Mon, Wed');
  assert.deepEqual(parseTime('7:05'), { h: 7, m: 5 });
  assert.deepEqual(parseTime('99:99'), { h: 23, m: 59 });
});

test('alarm schedule → automation', () => {
  const a = toAutomation({ id: 'abc', kind: 'alarm', entityId: 'alarm_control_panel.home', enabled: true, time: '22:30', days: [0, 1, 2, 3, 4, 5, 6], alarm: { mode: 'armed_night' } });
  assert.equal(a.id, automationId({ id: 'abc' }));
  assert.deepEqual(a.triggers, [{ trigger: 'time', at: '22:30:00' }]);
  assert.deepEqual(a.conditions, []);
  assert.deepEqual(a.actions, [{ action: 'alarm_control_panel.alarm_arm_night', target: { entity_id: 'alarm_control_panel.home' } }]);
});

test('alarm with code and weekdays', () => {
  const a = toAutomation({ id: 'x', kind: 'alarm', entityId: 'alarm_control_panel.home', enabled: true, time: '08:00', days: [1, 2, 3, 4, 5], alarm: { mode: 'armed_away', code: '1234' } });
  assert.deepEqual(a.conditions, [{ condition: 'time', weekday: ['mon', 'tue', 'wed', 'thu', 'fri'] }]);
  assert.deepEqual(a.actions[0].data, { code: '1234' });
});

test('climate schedule → automation', () => {
  const s = { id: 'c', kind: 'climate', entityId: 'climate.t', enabled: true, time: '06:30', days: [], climate: { hvacMode: 'heat_cool', low: 66, high: 74, fanMode: 'auto' } };
  const a = toAutomation(s);
  assert.deepEqual(
    a.actions.map((x) => x.action),
    ['climate.set_hvac_mode', 'climate.set_temperature', 'climate.set_fan_mode'],
  );
  assert.deepEqual(a.actions[1].data, { target_temp_low: 66, target_temp_high: 74 });
  assert.equal(describeAction(s), 'Heat & cool · 66–74° · fan auto');
  const off = toAutomation({ ...s, climate: { hvacMode: 'off', temperature: 70 } });
  assert.equal(off.actions.length, 1);
});

test('next run', () => {
  const from = new Date(2026, 11, 1, 12, 0); // Tue
  assert.equal(nextRun({ time: '13:00', days: [], enabled: true }, from).getHours(), 13);
  assert.equal(nextRun({ time: '11:00', days: [], enabled: true }, from).getDate(), 2);
  assert.equal(nextRun({ time: '09:00', days: [6], enabled: true }, from).getDay(), 6);
  assert.equal(nextRun({ time: '09:00', days: [], enabled: false }, from), null);
});
