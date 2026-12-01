import { useEffect, useSyncExternalStore } from 'react';

import { dayKey } from '@/calendar/dates';
import { useHass } from '@/ha/HomeAssistantProvider';
import { loadJSON, saveJSON } from '@/state/storage';

/**
 * Home Assistant notifications plus what you've already looked at on this device.
 * One feed (mounted once in the root layout) keeps it current; anything can read it.
 */
export interface HaNotification {
  id: string;
  title?: string;
  message: string;
  createdAt: string;
}

interface SeenState {
  notifications: string[];
  /** the last day (YYYY-MM-DD) the Calendar tab was opened */
  calendarDay: string;
}

const KEY = 'glass-home/seen/v1';
let notifications: HaNotification[] = [];
let seen: SeenState = { notifications: [], calendarDay: '' };
let snapshot = { notifications, seen };
const listeners = new Set<() => void>();
const emit = () => {
  snapshot = { notifications, seen };
  listeners.forEach((l) => l());
};
loadJSON<SeenState>(KEY, seen).then((s) => {
  seen = s;
  emit();
});

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const get = () => snapshot;

export function useAttention() {
  const s = useSyncExternalStore(subscribe, get, get);
  const unseen = s.notifications.filter((n) => !s.seen.notifications.includes(n.id));
  return {
    notifications: s.notifications,
    unseenNotifications: unseen,
    calendarSeenToday: s.seen.calendarDay === dayKey(new Date()),
  };
}

export function markNotificationsSeen() {
  seen = { ...seen, notifications: notifications.map((n) => n.id) };
  saveJSON(KEY, seen);
  emit();
}

export function markCalendarSeen() {
  const today = dayKey(new Date());
  if (seen.calendarDay === today) return;
  seen = { ...seen, calendarDay: today };
  saveJSON(KEY, seen);
  emit();
}

function setNotifications(list: HaNotification[]) {
  notifications = list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // forget "seen" marks for notifications that no longer exist
  seen = { ...seen, notifications: seen.notifications.filter((id) => list.some((n) => n.id === id)) };
  emit();
}

const demoNotifications = (): HaNotification[] => [
  { id: 'demo-1', title: 'Low battery', message: 'Back Door lock battery is at 18%.', createdAt: new Date(Date.now() - 3 * 3600e3).toISOString() },
  { id: 'demo-2', title: 'Update available', message: 'Home Assistant Core 2026.12 is ready to install.', createdAt: new Date(Date.now() - 26 * 3600e3).toISOString() },
];

type Raw = { notification_id: string; title?: string | null; message: string; created_at: string };

/** Keeps the notification list in sync with Home Assistant. Mount once. */
export function NotificationsFeed() {
  const { status, subscribeMessage } = useHass();
  useEffect(() => {
    if (status === 'demo') {
      setNotifications(demoNotifications());
      return;
    }
    if (status !== 'connected') return;
    let current: Record<string, Raw> = {};
    let stop: (() => void) | undefined;
    let cancelled = false;
    subscribeMessage<{ type: 'current' | 'added' | 'updated' | 'removed'; notifications: Record<string, Raw> }>(
      (msg) => {
        if (msg.type === 'current') current = { ...msg.notifications };
        else if (msg.type === 'removed') for (const id of Object.keys(msg.notifications)) delete current[id];
        else current = { ...current, ...msg.notifications };
        setNotifications(Object.values(current).map((n) => ({ id: n.notification_id, title: n.title ?? undefined, message: n.message, createdAt: n.created_at })));
      },
      { type: 'persistent_notification/subscribe' },
    )
      .then((u) => (cancelled ? u() : (stop = u)))
      .catch(() => {});
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [status, subscribeMessage]);
  return null;
}

/** Dismiss a notification in Home Assistant (demo: just drop it). */
export async function dismissNotification(id: string, callService: (d: string, s: string, data?: Record<string, unknown>) => Promise<void>, demo: boolean) {
  if (demo) setNotifications(notifications.filter((n) => n.id !== id));
  else await callService('persistent_notification', 'dismiss', { notification_id: id });
}
