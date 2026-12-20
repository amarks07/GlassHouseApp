import { useState } from 'react';

import { useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { DEFAULT_SECURITY, scheduleGuard, trackedPeople } from '@/security/automation';
import { useSettings } from '@/state/settings';
import { automationId, toAutomation, type Schedule, type ScheduleKind } from './schedules';
import { useSharedSchedules } from './SharedSchedules';

export const newScheduleId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Schedules for one alarm panel / thermostat / light / plug. Home Assistant holds them (one
 * automation each, turned off by disabling its trigger), so everyone using this Home Assistant
 * sees and edits the same list. Offline the last list read is shown; in demo mode they are only
 * kept in the app.
 */
export function useSchedules(kind: ScheduleKind, entityId: string | undefined) {
  const { settings, update } = useSettings();
  const { apiSend, callService, status } = useHass();
  const shared = useSharedSchedules();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const live = status === 'connected';
  const all = (live ? shared.list : null) ?? settings.schedules ?? [];
  const mine = all.filter((s) => s.kind === kind && s.entityId === entityId);
  // the Night schedule's pair lives on its own card
  const list = mine.filter((s) => !s.group).sort((a, b) => a.time.localeCompare(b.time));
  const night = mine.filter((s) => s.group === 'night');
  const entities = useAllEntities();
  const security = { ...DEFAULT_SECURITY, ...settings.security };
  const guard = scheduleGuard(security, trackedPeople(security, Object.keys(entities)));

  const sync = async (s: Schedule | null, removeId?: string) => {
    if (!live) return;
    if (s) {
      await apiSend('POST', `/api/config/automation/config/${automationId(s)}`, toAutomation(s, guard));
      // turned off by hand in Home Assistant: switching the schedule on turns it back on
      const entity = shared.entityOf[automationId(s)];
      if (s.enabled && entity && entities[entity]?.state === 'off') await callService('automation', 'turn_on', { entity_id: entity });
      shared.put(s);
    } else if (removeId) {
      // deleting an automation that isn't there is fine
      await apiSend('DELETE', `/api/config/automation/config/${removeId}`).catch(() => {});
      shared.drop(removeId.replace(/^glass_house_/, ''));
    }
  };

  const run = async (next: Schedule[], s: Schedule | null, removeId?: string) => {
    setBusy(true);
    setError(null);
    try {
      await sync(s, removeId);
      update({ schedules: next });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return {
    list,
    night,
    error: error ?? (live ? shared.error : null),
    busy,
    synced: live,
    save: (s: Schedule) => run([...all.filter((x) => x.id !== s.id), s], s),
    /** add several at once (a daily plan) */
    saveMany: async (items: Schedule[]) => {
      setBusy(true);
      setError(null);
      try {
        for (const s of items) await sync(s);
        update({ schedules: [...all.filter((x) => !items.some((i) => i.id === x.id)), ...items] });
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    toggle: (s: Schedule, enabled: boolean) => run(all.map((x) => (x.id === s.id ? { ...s, enabled } : x)), { ...s, enabled }),
    remove: (s: Schedule) => run(all.filter((x) => x.id !== s.id), null, automationId(s)),
  };
}
