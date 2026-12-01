import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { nameOf } from '@/ha/format';
import { useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { useSettings } from '@/state/settings';
import { dayKey, fromHaEvent, toLocalIso, type CalEvent, type HaEventTime } from './dates';
import { demoCreate, demoDelete, demoEvents } from './demo';

export const CALENDAR_COLORS = ['#3b82f6', '#ff9f0a', '#34c759', '#bf5af2', '#ff453a', '#64d2ff', '#ffd60a', '#ff6482'];

// Home Assistant CalendarEntityFeature flags
const CREATE_EVENT = 1;
const DELETE_EVENT = 2;

export interface CalendarInfo {
  id: string;
  /** what the user named it (e.g. "Alex"), else Home Assistant's name */
  name: string;
  haName: string;
  color: string;
  hidden: boolean;
  canCreate: boolean;
  canDelete: boolean;
}

/** Every calendar.* entity in Home Assistant (one per Google calendar, local calendar, etc.). */
export function useCalendars(): CalendarInfo[] {
  const entities = useAllEntities();
  const { settings } = useSettings();
  return useMemo(() => {
    const list = Object.values(entities)
      .filter((e) => e.entity_id.startsWith('calendar.'))
      .sort((a, b) => a.entity_id.localeCompare(b.entity_id));
    return list.map((e, i) => {
      const pref = settings.calendarPrefs[e.entity_id] ?? {};
      const features = Number(e.attributes.supported_features ?? 0);
      const haName = nameOf(e, e.entity_id);
      return {
        id: e.entity_id,
        haName,
        name: pref.label?.trim() || haName,
        color: pref.color ?? CALENDAR_COLORS[i % CALENDAR_COLORS.length],
        hidden: !!pref.hidden,
        canCreate: (features & CREATE_EVENT) !== 0,
        canDelete: (features & DELETE_EVENT) !== 0,
      };
    });
  }, [entities, settings.calendarPrefs]);
}

/* A tiny version counter so every calendar view refetches after an add / delete. */
let version = 0;
const listeners = new Set<() => void>();
const bump = () => {
  version++;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getVersion = () => version;

interface Loaded {
  key: string;
  events: CalEvent[];
  errors: string[];
}

/** Events from the given calendars between start (inclusive) and end (exclusive). */
export function useCalendarEvents(calendarIds: string[], start: Date, end: Date) {
  const { status, apiGet } = useHass();
  const v = useSyncExternalStore(subscribe, getVersion, getVersion);
  const [reload, setReload] = useState(0);
  const demo = status === 'demo';
  const key = `${calendarIds.join(',')}|${dayKey(start)}|${dayKey(end)}|${v}|${reload}|${status}`;
  const [loaded, setLoaded] = useState<Loaded>({ key: '', events: [], errors: [] });

  useEffect(() => {
    let alive = true;
    (async () => {
      if (demo) {
        await new Promise((r) => setTimeout(r, 250));
        const ids = new Set(calendarIds);
        if (alive) setLoaded({ key, events: demoEvents(start, end).filter((e) => ids.has(e.calendarId)), errors: [] });
        return;
      }
      if (status !== 'connected' || calendarIds.length === 0) {
        if (alive) setLoaded({ key, events: [], errors: [] });
        return;
      }
      const q = `start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`;
      const results = await Promise.allSettled(
        calendarIds.map(async (id) => {
          const raw = await apiGet<{ summary?: string; start: HaEventTime; end: HaEventTime; uid?: string; recurrence_id?: string; location?: string; description?: string }[]>(
            `/api/calendars/${id}?${q}`,
          );
          return raw.map((e) => fromHaEvent(id, e));
        }),
      );
      if (!alive) return;
      const events: CalEvent[] = [];
      const errors: string[] = [];
      results.forEach((r, i) => (r.status === 'fulfilled' ? events.push(...r.value) : errors.push(`${calendarIds[i]}: ${r.reason instanceof Error ? r.reason.message : 'failed'}`)));
      setLoaded({ key, events, errors });
    })();
    return () => {
      alive = false;
    };
    // `key` captures every input
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return {
    events: loaded.events,
    errors: loaded.errors,
    /** true until the current range / calendars have loaded (stale events stay visible meanwhile) */
    loading: loaded.key !== key,
    refresh: () => setReload((n) => n + 1),
  };
}

export interface NewEvent {
  calendarId: string;
  summary: string;
  allDay: boolean;
  start: Date;
  /** exclusive end; for all-day events, midnight after the last day */
  end: Date;
  location?: string;
  description?: string;
}

export function useCalendarActions() {
  const { status, sendMessage } = useHass();
  const demo = status === 'demo';

  const create = async (e: NewEvent) => {
    if (demo) {
      await new Promise((r) => setTimeout(r, 300));
      demoCreate({ ...e, location: e.location || undefined, description: e.description || undefined });
    } else {
      await sendMessage({
        type: 'calendar/event/create',
        entity_id: e.calendarId,
        event: {
          summary: e.summary,
          dtstart: e.allDay ? dayKey(e.start) : toLocalIso(e.start),
          dtend: e.allDay ? dayKey(e.end) : toLocalIso(e.end),
          ...(e.location ? { location: e.location } : {}),
          ...(e.description ? { description: e.description } : {}),
        },
      });
    }
    bump();
  };

  const remove = async (e: CalEvent) => {
    if (demo) {
      await new Promise((r) => setTimeout(r, 300));
      if (e.uid) demoDelete(e.uid);
    } else {
      if (!e.uid) throw new Error("This event can't be deleted from here");
      await sendMessage({
        type: 'calendar/event/delete',
        entity_id: e.calendarId,
        uid: e.uid,
        ...(e.recurrenceId ? { recurrence_id: e.recurrenceId } : {}),
      });
    }
    bump();
  };

  return { create, remove };
}

export function errorText(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return 'Something went wrong';
}
