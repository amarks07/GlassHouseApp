import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dayKey, eventDayKeys, eventsByDay, fromHaEvent, monthGrid, nextQuarterHour, toLocalIso } from '../src/calendar/dates.ts';

test('month grid starts on Sunday and has 42 days', () => {
  const g = monthGrid(2026, 11); // December 2026 starts on a Tuesday
  assert.equal(g.length, 42);
  assert.equal(g[0].getDay(), 0);
  assert.equal(dayKey(g[0]), '2026-11-29');
  assert.equal(dayKey(g[2]), '2026-12-01');
});

test('month grid can start on Monday', () => {
  const g = monthGrid(2026, 11, 1);
  assert.equal(g[0].getDay(), 1);
  assert.equal(dayKey(g[1]), '2026-12-01');
});

test('all-day events use local dates and an exclusive end', () => {
  const e = fromHaEvent('calendar.a', { summary: 'Trip', start: { date: '2026-12-03' }, end: { date: '2026-12-06' } });
  assert.equal(e.allDay, true);
  assert.deepEqual(eventDayKeys(e), ['2026-12-03', '2026-12-04', '2026-12-05']);
});

test('timed event ending at midnight stays on one day', () => {
  const e = fromHaEvent('calendar.a', { summary: 'Late', start: { dateTime: new Date(2026, 11, 3, 22, 0).toISOString() }, end: { dateTime: new Date(2026, 11, 4, 0, 0).toISOString() } });
  assert.deepEqual(eventDayKeys(e), ['2026-12-03']);
});

test('missing title and bad end are repaired', () => {
  const s = new Date(2026, 11, 3, 9, 0).toISOString();
  const e = fromHaEvent('calendar.a', { start: { dateTime: s }, end: { dateTime: s } });
  assert.equal(e.summary, '(No title)');
  assert.equal(e.end.getTime() - e.start.getTime(), 30 * 60_000);
});

test('events by day: all-day first, then by time', () => {
  const day = (h) => ({ dateTime: new Date(2026, 11, 3, h).toISOString() });
  const list = [
    fromHaEvent('c', { summary: 'B', start: day(15), end: day(16) }),
    fromHaEvent('c', { summary: 'All', start: { date: '2026-12-03' }, end: { date: '2026-12-04' } }),
    fromHaEvent('c', { summary: 'A', start: day(9), end: day(10) }),
  ];
  assert.deepEqual(eventsByDay(list).get('2026-12-03').map((e) => e.summary), ['All', 'A', 'B']);
});

test('next quarter hour', () => {
  assert.equal(nextQuarterHour(new Date(2026, 0, 1, 9, 7)).getMinutes(), 15);
  assert.equal(nextQuarterHour(new Date(2026, 0, 1, 9, 45)).getHours(), 10);
});

test('local ISO keeps the wall-clock time', () => {
  assert.match(toLocalIso(new Date(2026, 11, 3, 18, 30)), /^2026-12-03T18:30:00[+-]\d\d:\d\d$/);
});
