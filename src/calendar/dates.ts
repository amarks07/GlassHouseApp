// Pure date helpers for the calendar (no React Native imports; unit-tested in tests/).

export interface HaEventTime {
  dateTime?: string;
  date?: string;
}

export interface CalEvent {
  /** calendar entity id, e.g. calendar.alex */
  calendarId: string;
  uid?: string;
  recurrenceId?: string;
  summary: string;
  start: Date;
  /** exclusive end (an all-day event on the 3rd ends at 00:00 on the 4th) */
  end: Date;
  allDay: boolean;
  location?: string;
  description?: string;
}

export const DAY_MS = 86_400_000;

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
}

export function addMinutes(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 60_000);
}

/** The same time of day on another day. */
export function onDay(d: Date, day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), d.getHours(), d.getMinutes());
}

/** Where an event's end lands when its start moves: same length, by wall clock (so it survives daylight saving). */
export function shiftEnd(start: Date, end: Date, newStart: Date): Date {
  const days = Math.round((startOfDay(newStart).getTime() - startOfDay(start).getTime()) / DAY_MS);
  const minutes = newStart.getHours() * 60 + newStart.getMinutes() - (start.getHours() * 60 + start.getMinutes());
  return addMinutes(addDays(end, days), minutes);
}

/** An end that isn't after the start becomes one hour after it. */
export function endAfter(start: Date, end: Date): Date {
  return end > start ? end : addMinutes(start, 60);
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Local calendar day as YYYY-MM-DD (not UTC). */
export function dayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** "2026-12-03" → local midnight on that day (Date("2026-12-03") would be UTC). */
export function parseDateOnly(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** The 6×7 = 42 days shown for a month, starting on Sunday (weekStartsOn 0) or Monday (1). */
export function monthGrid(year: number, month: number, weekStartsOn: 0 | 1 = 0): Date[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() - weekStartsOn + 7) % 7;
  const start = new Date(year, month, 1 - lead);
  return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

/** Turn Home Assistant's event JSON into a CalEvent. */
export function fromHaEvent(calendarId: string, e: { summary?: string; start: HaEventTime; end: HaEventTime; uid?: string; recurrence_id?: string; location?: string; description?: string }): CalEvent {
  const allDay = !e.start.dateTime && !!e.start.date;
  const start = allDay ? parseDateOnly(e.start.date!) : new Date(e.start.dateTime!);
  let end = e.end.dateTime ? new Date(e.end.dateTime) : e.end.date ? parseDateOnly(e.end.date) : start;
  if (end <= start) end = allDay ? addDays(start, 1) : addMinutes(start, 30);
  return {
    calendarId,
    uid: e.uid,
    recurrenceId: e.recurrence_id,
    summary: e.summary?.trim() || '(No title)',
    start,
    end,
    allDay,
    location: e.location || undefined,
    description: e.description || undefined,
  };
}

/** Every day key an event touches (multi-day events show on each day). */
export function eventDayKeys(e: CalEvent): string[] {
  const keys: string[] = [];
  // the end is exclusive: an event ending exactly at midnight doesn't touch that day
  const last = new Date(e.end.getTime() - 1);
  for (let d = startOfDay(e.start); d <= last && keys.length < 400; d = addDays(d, 1)) keys.push(dayKey(d));
  return keys.length ? keys : [dayKey(e.start)];
}

/** Group events by day key, all-day first then by start time. */
export function eventsByDay(events: CalEvent[]): Map<string, CalEvent[]> {
  const map = new Map<string, CalEvent[]>();
  for (const e of events) for (const k of eventDayKeys(e)) map.set(k, [...(map.get(k) ?? []), e]);
  for (const list of map.values()) list.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime() || a.summary.localeCompare(b.summary));
  return map;
}

/** Round up to the next quarter hour — a sensible default start time for a new event. */
export function nextQuarterHour(now: Date): Date {
  const d = new Date(now.getTime());
  d.setSeconds(0, 0);
  const add = (15 - (d.getMinutes() % 15)) % 15 || 15;
  return addMinutes(d, add);
}

/** Local ISO string without a timezone suffix shift: "2026-12-03T18:30:00-06:00". */
export function toLocalIso(d: Date): string {
  const pad = (n: number) => String(Math.abs(n)).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${sign}${pad(Math.trunc(off / 60))}:${pad(off % 60)}`;
}
