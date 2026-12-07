import { useEffect, useMemo, useState } from 'react';

import { toAutomation } from '@/automation/schedules';
import { domainOf } from '@/ha/format';
import { useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { useSettings } from '@/state/settings';
import {
  CAMERA_AUTOMATION_ID,
  DEFAULT_SECURITY,
  HELPER_ENTITY,
  HELPER_NAME,
  PRESENCE_AUTOMATION_ID,
  SECURITY_MODES,
  cameraAutomation,
  cameraStatus,
  findReolinkSwitches,
  presenceAutomation,
  scheduleGuard,
  selectedSwitches,
  trackedPeople,
  type SecurityPrefs,
} from './automation';

type RegistryEntry = { entity_id: string; platform?: string; translation_key?: string | null };

/**
 * The security mode (alarm panel, or the Glass House helper), Reolink switches, phone
 * locations, and the Home Assistant automations that tie them together.
 */
export function useSecurity() {
  const { settings, update } = useSettings();
  const { status, sendMessage, apiSend, callService } = useHass();
  const entities = useAllEntities();
  const live = status === 'connected';
  const prefs: SecurityPrefs = useMemo(() => ({ ...DEFAULT_SECURITY, ...settings.security }), [settings.security]);
  const [registry, setRegistry] = useState<RegistryEntry[] | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // the entity registry knows which switches really are Reolink's
  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    sendMessage<RegistryEntry[]>({ type: 'config/entity_registry/list' })
      .then((r) => !cancelled && setRegistry(r))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [live, sendMessage]);

  const ids = useMemo(() => Object.keys(entities), [entities]);
  const alarm = useMemo(() => ids.find((id) => domainOf(id) === 'alarm_control_panel'), [ids]);
  const modeEntity = alarm ?? (entities[HELPER_ENTITY] ? HELPER_ENTITY : '');
  const found = useMemo(() => findReolinkSwitches(ids, registry), [ids, registry]);
  const peopleIds = useMemo(() => trackedPeople(prefs, ids), [prefs, ids]);
  const candidates = useMemo(() => ids.filter((id) => id.startsWith('person.') || (id.startsWith('device_tracker.') && entities[id]?.attributes.source_type === 'gps')).sort(), [ids, entities]);
  const name = (id: string) => String(entities[id]?.attributes.friendly_name ?? id.split('.')[1]);
  const people = peopleIds.map((id) => ({ id, name: name(id), state: entities[id]?.state }));
  const now = cameraStatus(prefs, modeEntity ? entities[modeEntity]?.state : undefined, people, alarm ? 'Alarm' : 'Security');

  // demo house: play the automation's part so the switches visibly follow along
  const demo = !live && settings.demoMode;
  const demoTargets = demo && prefs.camerasFollow ? selectedSwitches(prefs, found) : [];
  const demoWrong = demoTargets.filter((id) => (entities[id]?.state === 'on') !== now.on);
  useEffect(() => {
    if (!demoWrong.length) return;
    callService('switch', now.on ? 'turn_on' : 'turn_off', { entity_id: demoWrong }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoWrong.join(), now.on]);

  /** What Home Assistant should have for these settings. */
  const plan = (p: SecurityPrefs) => {
    const ppl = trackedPeople(p, ids);
    return {
      camera: cameraAutomation(p, modeEntity, selectedSwitches(p, found), ppl),
      presence: presenceAutomation(p, modeEntity, ppl),
      guard: scheduleGuard(p, ppl),
    };
  };

  const sync = async (p: SecurityPrefs) => {
    if (!live) return;
    const { camera, presence, guard } = plan(p);
    const put = (id: string, cfg: Record<string, unknown> | null) =>
      cfg ? apiSend('POST', `/api/config/automation/config/${id}`, cfg) : apiSend('DELETE', `/api/config/automation/config/${id}`).catch(() => {});
    await put(CAMERA_AUTOMATION_ID, camera);
    await put(PRESENCE_AUTOMATION_ID, presence);
    // alarm schedules pick up (or drop) the "not while someone's home" rule
    for (const s of (settings.schedules ?? []).filter((x) => x.kind === 'alarm' && x.enabled && x.entityId === modeEntity)) {
      await apiSend('POST', `/api/config/automation/config/glass_house_${s.id}`, toAutomation(s, guard));
    }
    return JSON.stringify([camera, presence, guard]);
  };

  const apply = async (patch: Partial<SecurityPrefs>) => {
    const next = { ...prefs, ...patch };
    update({ security: next });
    setBusy(true);
    setError(null);
    try {
      const sig = await sync(next);
      if (sig) update({ securitySynced: sig });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // new cameras, people or a new alarm panel change what Home Assistant should have: catch up
  const want = live && registry ? JSON.stringify([plan(prefs).camera, plan(prefs).presence, plan(prefs).guard]) : null;
  const stale = want !== null && want !== settings.securitySynced && (prefs.camerasFollow || prefs.presence || !!settings.securitySynced);
  useEffect(() => {
    if (!stale) return;
    let cancelled = false;
    sync(prefs)
      .then((sig) => !cancelled && sig && update({ securitySynced: sig }))
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale, want]);

  /** Homes with cameras but no alarm panel get a Glass House security helper in Home Assistant. */
  const createHelper = async () => {
    setBusy(true);
    setError(null);
    try {
      await sendMessage({ type: 'input_select/create', name: HELPER_NAME, options: SECURITY_MODES, icon: 'mdi:shield-home' });
      await callService('input_select', 'select_option', { entity_id: HELPER_ENTITY, option: 'disarmed' }).catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return { prefs, apply, live, busy, error, modeEntity, alarm, found, people, candidates, name, now, createHelper };
}
