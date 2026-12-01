import { useCallback, useEffect, useMemo, useRef } from 'react';

import { addDays, startOfDay } from '@/calendar/dates';
import { useCalendarEvents, useCalendars } from '@/calendar/useCalendar';
import { useHass } from '@/ha/HomeAssistantProvider';
import { useSheets, type SheetsApi } from '@/sheets/context';
import { requestWake } from '@/shell/Screensaver';
import { useSettings, type Settings } from '@/state/settings';
import { colors } from '@/theme';
import { CameraMotion } from './CameraMotion';
import { playChime } from './chime';
import { inQuietHours, ruleFires, type AlertRule } from './rules';
import { useAttention } from './seen';

const PRESET_LOOK: Record<AlertRule['preset'], { icon: string; color: string }> = {
  doorbell: { icon: 'bell', color: colors.blue },
  appliance: { icon: 'check', color: colors.green },
  motion: { icon: 'cam', color: colors.orange },
  custom: { icon: 'zap', color: colors.blue },
};

const quiet = (s: Settings) => s.quietHours && inQuietHours(new Date(), s.quietStart, s.quietEnd);

/** Run a rule's action now (also used by the "Test" button in Settings). */
export function fireAlert(rule: AlertRule, sheets: SheetsApi, settings: Settings) {
  requestWake();
  if (rule.chime && !quiet(settings)) playChime(settings.chimeVolume);
  const autoCloseSec = rule.autoCloseSec || undefined;
  if (rule.action === 'camera' && rule.cameraId) {
    sheets.open({ kind: 'camera', entityId: rule.cameraId, reason: rule.name, autoCloseSec });
  } else {
    const look = PRESET_LOOK[rule.preset];
    sheets.open({ kind: 'alert', title: rule.name, message: rule.message, icon: look.icon, color: look.color, autoCloseSec });
  }
}

/** Watches the entities in your alert rules and pops up a camera or an alert when one fires. */
export function AlertsEngine() {
  const { store } = useHass();
  const { settings } = useSettings();
  const sheets = useSheets();
  const latest = useRef({ settings, sheets });
  useEffect(() => {
    latest.current = { settings, sheets };
  });

  const rules = settings.alertRules;
  const watched = useMemo(() => [...new Set(rules.filter((r) => r.enabled && r.entityId).map((r) => r.entityId))].join('|'), [rules]);

  useEffect(() => {
    if (!watched) return;
    const ids = watched.split('|');
    const prev = new Map<string, string | undefined>(ids.map((id) => [id, store.getAll()[id]?.state]));
    return store.subscribe(() => {
      const all = store.getAll();
      for (const id of ids) {
        const next = all[id]?.state;
        const before = prev.get(id);
        if (next === before) continue;
        prev.set(id, next);
        const { settings: s, sheets: sh } = latest.current;
        for (const rule of s.alertRules) if (rule.entityId === id && ruleFires(rule, before, next)) fireAlert(rule, sh, s);
      }
    });
  }, [watched, store]);

  return null;
}

/**
 * Hub presence chime: when someone walks up (seen by this tablet's camera or a Home
 * Assistant motion/presence sensor) and there are notifications or today's events you
 * haven't looked at, wake the screen, chime once and show what's waiting.
 */
export function PresenceEngine() {
  const { settings } = useSettings();
  const { store } = useHass();
  const sheets = useSheets();
  const { unseenNotifications, calendarSeenToday } = useAttention();
  const calendars = useCalendars();
  const [today] = useMemo(() => [startOfDay(new Date())], []);
  const ids = useMemo(() => calendars.filter((c) => !c.hidden).map((c) => c.id), [calendars]);
  const { events } = useCalendarEvents(settings.presenceChime && settings.chimeForEvents ? ids : [], today, addDays(today, 1));
  const lastChime = useRef(0);

  const summary = useRef({ notes: 0, events: 0 });
  useEffect(() => {
    summary.current = {
      notes: settings.chimeForNotifications ? unseenNotifications.length : 0,
      events: settings.chimeForEvents && !calendarSeenToday ? events.length : 0,
    };
  });

  const onPresence = useCallback(() => {
    // walking up wakes the hub straight away — no tap needed
    if (settings.wakeOnApproach) requestWake();
    if (!settings.presenceChime) return;
    const now = Date.now();
    if (now - lastChime.current < settings.chimeCooldownMin * 60_000) return;
    const { notes, events: evs } = summary.current;
    const waiting = notes > 0 || evs > 0;
    if (!waiting && !settings.chimeOnWalkBy) return;
    if (quiet(settings)) return;
    lastChime.current = now;
    requestWake();
    playChime(settings.chimeVolume);
    // nothing waiting: just the greeting chime (awake or asleep), no pop-up
    if (!waiting) return;
    const parts = [notes ? `${notes} new notification${notes === 1 ? '' : 's'}` : null, evs ? `${evs} event${evs === 1 ? '' : 's'} today` : null].filter(Boolean);
    sheets.open({ kind: 'alert', title: 'Welcome back', message: `You have ${parts.join(' and ')}.`, icon: 'bell', color: colors.blue, autoCloseSec: 20 });
  }, [settings, sheets]);

  // Home Assistant sensor as the trigger
  const watching = settings.presenceChime || settings.wakeOnApproach;
  const sensor = watching && settings.presenceSource === 'sensor' ? settings.presenceSensor : '';
  useEffect(() => {
    if (!sensor) return;
    let prev = store.getAll()[sensor]?.state;
    return store.subscribe(() => {
      const next = store.getAll()[sensor]?.state;
      if (next === prev) return;
      const before = prev;
      prev = next;
      if (ruleFires({ enabled: true, to: 'on' }, before, next) || ruleFires({ enabled: true, to: 'home' }, before, next) || ruleFires({ enabled: true, to: 'detected' }, before, next)) onPresence();
    });
  }, [sensor, store, onPresence]);

  if (!watching || settings.presenceSource !== 'camera') return null;
  return <CameraMotion sensitivity={settings.presenceSensitivity} onMotion={onPresence} />;
}

