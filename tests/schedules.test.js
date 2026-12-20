import assert from 'node:assert/strict';

import { automationId, dailyPlan, dayProfile, describeAction, describeDays, nextRun, parseTime, toAutomation , nightPlanFrom, nightSchedules, toAutomation as toAuto2, DEFAULT_NIGHT, groupKey, canSchedulePower, scheduleFromAutomation } from '../src/automation/schedules.ts';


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

test('day profile carries the night over and splits the day', async () => {

  const plan = dailyPlan({ entityId: 'climate.t', mode: 'heat', comfort: 70, days: [1, 2, 3, 4, 5], idFor: (i) => `p${i}` });
  assert.deepEqual(plan.map((s) => [s.name, s.time, s.climate.temperature]), [
    ['Wake', '06:30', 70],
    ['Leave', '08:30', 64],
    ['Return', '17:30', 70],
    ['Sleep', '22:00', 66],
  ]);
  const tue = dayProfile(plan, 2);
  assert.deepEqual(tue.map((x) => [x.start, x.end, x.schedule?.name]), [
    [0, 390, 'Sleep'],
    [390, 510, 'Wake'],
    [510, 1050, 'Leave'],
    [1050, 1320, 'Return'],
    [1320, 1440, 'Sleep'],
  ]);
  // Saturday: no plan that day, Friday night's Sleep holds all day
  assert.deepEqual(dayProfile(plan, 6).map((x) => [x.start, x.end, x.schedule?.name]), [[0, 1440, 'Sleep']]);
  assert.deepEqual(dayProfile([], 3), [{ start: 0, end: 1440, schedule: null }]);
  const cool = dailyPlan({ entityId: 'c', mode: 'cool', comfort: 74, days: [], idFor: String });
  assert.deepEqual(cool.map((s) => s.climate.temperature), [74, 80, 74, 77]);
});
test('night plan: bedtime arms Night unless Away, wake-up only undoes Night, next-day wrap', () => {
  const [a, b] = nightSchedules('alarm_control_panel.home', { ...DEFAULT_NIGHT, enabled: true, days: [0, 1, 2, 3, 4], start: '22:30', end: '06:30' });
  assert.deepEqual(a.days, [0, 1, 2, 3, 4]);
  assert.deepEqual(b.days, [1, 2, 3, 4, 5]);
  const ta = toAuto2(a), tb = toAuto2(b);
  assert.equal(ta.actions[0].action, 'alarm_control_panel.alarm_arm_night');
  assert.deepEqual(ta.conditions.find((c) => c.condition === 'state').state, ['disarmed', 'armed_home']);
  assert.equal(tb.actions[0].action, 'alarm_control_panel.alarm_arm_home');
  assert.deepEqual(tb.conditions.find((c) => c.condition === 'state').state, ['armed_night']);
  // same-day window (nap) and Saturday-night wrap
  assert.deepEqual(nightSchedules('x', { ...DEFAULT_NIGHT, start: '01:00', end: '07:00', days: [6] })[1].days, [6]);
  assert.deepEqual(nightSchedules('x', { ...DEFAULT_NIGHT, days: [6] })[1].days, [0]);
  // helper entity uses select_option; plan reads back
  const [h] = nightSchedules('input_select.glass_house_security', { ...DEFAULT_NIGHT, enabled: true });
  assert.equal(toAuto2(h).actions[0].action, 'input_select.select_option');
  assert.deepEqual(nightPlanFrom([a, b]), { enabled: true, start: '22:30', end: '06:30', days: [0, 1, 2, 3, 4], morning: 'armed_home', code: undefined });
});

test('power schedules → automation', () => {
  const base = { id: 'p', kind: 'power', enabled: true, time: '19:00', days: [] };
  const plug = toAutomation({ ...base, entityId: 'switch.porch_plug', device: 'Porch plug', power: { on: true } });
  assert.deepEqual(plug.actions, [{ action: 'switch.turn_on', target: { entity_id: 'switch.porch_plug' } }]);
  assert.match(plug.alias, /Porch plug · Turn on at 19:00/);
  const dim = toAutomation({ ...base, entityId: 'light.desk', power: { on: true, brightness: 140 } });
  assert.deepEqual(dim.actions, [{ action: 'light.turn_on', target: { entity_id: 'light.desk' }, data: { brightness_pct: 100 } }]);
  const off = toAutomation({ ...base, entityId: 'light.desk', power: { on: false, brightness: 40 } });
  assert.deepEqual(off.actions, [{ action: 'light.turn_off', target: { entity_id: 'light.desk' } }]);
  assert.equal(describeAction({ ...base, entityId: 'light.desk', power: { on: true, brightness: 40 } }), 'Turn on at 40%');
  assert.equal(describeAction({ ...base, entityId: 'fan.x', power: { on: false } }), 'Turn off');
});

test('room-wide power schedule targets every light', () => {
  const ids = ['light.b', 'light.a'];
  assert.equal(groupKey(ids), 'lights:light.a,light.b');
  const a = toAutomation({ id: 'r', kind: 'power', entityId: groupKey(ids), targets: ids, enabled: true, time: '23:00', days: [], power: { on: false } });
  assert.deepEqual(a.actions, [{ action: 'light.turn_off', target: { entity_id: ids } }]);
  const mixed = toAutomation({ id: 'm', kind: 'power', entityId: 'x', targets: ['light.a', 'switch.b'], enabled: true, time: '23:00', days: [], power: { on: true } });
  assert.equal(mixed.actions[0].action, 'homeassistant.turn_on');
  assert.ok(canSchedulePower('switch.b') && canSchedulePower('light.a') && !canSchedulePower('sensor.t'));
});

test('schedules round-trip through Home Assistant so every device sees them', () => {
  const s = { id: 'abc', kind: 'power', entityId: 'switch.porch_plug', enabled: true, time: '19:00', days: [1, 2], power: { on: true }, device: 'Porch plug' };
  const cfg = toAutomation(s);
  assert.deepEqual(cfg.variables.haus_marks_schedule.enabled, undefined);
  assert.equal(cfg.triggers[0].enabled, undefined);
  assert.deepEqual(scheduleFromAutomation(cfg, 'on'), s);
  // someone turned the automation off in Home Assistant
  assert.equal(scheduleFromAutomation(cfg, 'off').enabled, false);
  // turned off in the app: kept in HA with its trigger disabled
  const off = toAutomation({ ...s, enabled: false });
  assert.equal(off.triggers[0].enabled, false);
  assert.equal(scheduleFromAutomation(off, 'on').enabled, false);
  // not a schedule, or tampered with
  assert.equal(scheduleFromAutomation({ id: 'glass_house_close_on_arm', triggers: [] }), null);
  assert.equal(scheduleFromAutomation({ ...cfg, id: 'glass_house_other' }), null);
  assert.equal(scheduleFromAutomation(null), null);
});
