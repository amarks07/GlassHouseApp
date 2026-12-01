// In-memory calendars for demo mode, built around today so there's always something to see.
import { addDays, addMinutes, startOfDay, type CalEvent } from './dates';

let events: CalEvent[] | null = null;
let seq = 0;

function seed(): CalEvent[] {
  const today = startOfDay(new Date());
  const at = (dayOffset: number, h: number, m = 0) => addMinutes(addDays(today, dayOffset), h * 60 + m);
  const timed = (calendarId: string, summary: string, day: number, h: number, m: number, mins: number, location?: string): CalEvent => ({
    calendarId,
    uid: `demo-${++seq}`,
    summary,
    start: at(day, h, m),
    end: addMinutes(at(day, h, m), mins),
    allDay: false,
    location,
  });
  const allDay = (calendarId: string, summary: string, day: number, days = 1): CalEvent => ({
    calendarId,
    uid: `demo-${++seq}`,
    summary,
    start: addDays(today, day),
    end: addDays(today, day + days),
    allDay: true,
  });
  return [
    timed('calendar.alex', 'Standup', 0, 9, 0, 15),
    timed('calendar.sam', 'Dentist', 0, 14, 30, 60, 'Main St Dental'),
    timed('calendar.family', 'Dinner at home', 0, 18, 30, 90),
    timed('calendar.alex', 'Gym', 1, 6, 30, 60),
    allDay('calendar.family', 'Trash & recycling', 1),
    timed('calendar.sam', 'Book club', 2, 19, 0, 120, 'Library'),
    timed('calendar.alex', 'Haircut', 3, 12, 0, 45),
    allDay('calendar.family', 'Weekend trip', 5, 2),
    timed('calendar.sam', 'Yoga', 7, 8, 0, 60),
    timed('calendar.family', 'Movie night', 8, 20, 0, 150),
    timed('calendar.alex', 'Team lunch', 10, 12, 0, 60, 'Downtown'),
    allDay('calendar.sam', 'Mom’s birthday', 12),
    timed('calendar.family', 'Groceries', -1, 10, 0, 60),
    timed('calendar.alex', 'Car service', -3, 8, 0, 120),
  ];
}

export function demoEvents(start: Date, end: Date): CalEvent[] {
  events ??= seed();
  return events.filter((e) => e.end > start && e.start < end);
}

export function demoCreate(e: Omit<CalEvent, 'uid'>) {
  events ??= seed();
  events.push({ ...e, uid: `demo-${++seq}` });
}

export function demoDelete(uid: string) {
  events = (events ?? seed()).filter((e) => e.uid !== uid);
}
