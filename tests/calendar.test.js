import assert from 'node:assert/strict';

import { dayKey, endAfter, eventDayKeys, eventsByDay, fromHaEvent, monthGrid, nextQuarterHour, onDay, shiftEnd, toLocalIso } from '../src/calendar/dates.ts';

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

test('moving the start keeps the length, also over several days and daylight saving', () => {
  const at = (...a) => new Date(2026, ...a);
  assert.deepEqual(shiftEnd(at(11, 21, 18, 30), at(11, 21, 19, 30), at(11, 23, 9, 0)), at(11, 23, 10, 0));
  assert.deepEqual(shiftEnd(at(11, 21, 23, 30), at(11, 22, 0, 30), at(11, 21, 22, 45)), at(11, 21, 23, 45));
  // Mar 8 2026 is the US change: a Saturday 6 PM to Sunday 6 PM event stays 6 PM to 6 PM
  assert.deepEqual(shiftEnd(at(2, 1, 18, 0), at(2, 2, 18, 0), at(2, 7, 18, 0)), at(2, 8, 18, 0));
});

test('picking an end date keeps the time; an end before the start becomes an hour after it', () => {
  const start = new Date(2026, 11, 21, 18, 30);
  assert.deepEqual(onDay(new Date(2026, 11, 21, 19, 30), new Date(2026, 11, 24)), new Date(2026, 11, 24, 19, 30));
  assert.deepEqual(endAfter(start, new Date(2026, 11, 21, 9, 0)), new Date(2026, 11, 21, 19, 30));
  assert.deepEqual(endAfter(start, new Date(2026, 11, 22, 9, 0)), new Date(2026, 11, 22, 9, 0));
});
