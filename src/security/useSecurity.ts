import { useEffect, useMemo, useRef, useState } from 'react';

import { toAutomation } from '@/automation/schedules';
import { domainOf } from '@/ha/format';
import { cameraInfos } from '@/ha/cameras';
import { useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { isGlassHousePhone } from '@/presence/presence';
import { streamEntityFor } from '@/widgets/cameraStreams';
import { useSettings } from '@/state/settings';
import {
  CAMERA_AUTOMATION_ID,
  DEFAULT_SECURITY,
  HELPER_ENTITY,
  HELPER_NAME,
  HELPER_TITLE,
  LOCK_AUTOMATION_ID,
  CLOSE_AUTOMATION_ID,
  DEFAULT_CLOSE_MODES,
  closeAutomation,
  selectedDoors,
  PRESENCE_AUTOMATION_ID,
  SECURITY_MODES,
  cameraAutomation,
  cameraStatus,
  findReolinkSwitches,
  lockAutomation,
  presenceAutomation,
  scheduleGuard,
  selectedLocks,
  selectedSwitches,
  trackedPeople,
  type SecurityMode,
  type SecurityPrefs,
} from './automation';
import { DEFAULT_DETECTIONS, detectionAutomation, findDetectionCameras, notifyTargets, type DetectionPrefs } from './detections';

type RegistryEntry = { entity_id: string; platform?: string; translation_key?: string | null; device_id?: string | null };

/**
 * The security mode (alarm panel, or the Haus Marks helper), Reolink switches, phone
 * locations, and the Home Assistant automations that tie them together.
 */
export function useSecurity() {
  const { settings, update } = useSettings();
  const { status, sendMessage, apiSend, callService, store } = useHass();
  const entities = useAllEntities();
  const live = status === 'connected';
  const prefs: SecurityPrefs = useMemo(() => ({ ...DEFAULT_SECURITY, ...settings.security }), [settings.security]);
  const [registry, setRegistry] = useState<RegistryEntry[] | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const detect: DetectionPrefs = useMemo(() => ({ ...DEFAULT_DETECTIONS, ...settings.detections }), [settings.detections]);
  const [services, setServices] = useState<Record<string, Record<string, unknown>> | undefined>(undefined);
  const [servicesTick, setServicesTick] = useState(0);

  // which phones have the Home Assistant app (notify.mobile_app_*)
  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    sendMessage<Record<string, Record<string, unknown>>>({ type: 'get_services' })
      .then((r) => !cancelled && setServices(r))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [live, sendMessage, servicesTick]);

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
  const lockIds = useMemo(() => ids.filter((id) => domainOf(id) === 'lock').sort(), [ids]);
  // garage doors and gates (including ones built from relays in Settings → Doors & gates)
  const doorIds = useMemo(
    () =>
      Object.values(entities)
        .filter((e) => domainOf(e.entity_id) === 'cover' && ['garage', 'gate', 'door', undefined].includes(e.attributes.device_class as string | undefined))
        .map((e) => e.entity_id)
        .sort(),
    [entities],
  );
  const phones = useMemo(() => notifyTargets(services), [services]);
  // Reolink detection sensors per camera; the picture comes from the camera's live entity
  const detectCameras = useMemo(() => {
    const cams = cameraInfos(entities, store.entityDevice);
    const cameraFor = (key: string, byDevice: boolean) => {
      const first = byDevice ? cams.find((c) => c.device === key)?.id : cams.find((c) => c.id.startsWith(`camera.${key}`))?.id;
      return first ? streamEntityFor(first, cams, 'fluent') : undefined;
    };
    const nameOf = (id: string) => String(entities[id]?.attributes.friendly_name ?? id.split('.')[1]);
    return findDetectionCameras(ids, registry, nameOf, cameraFor);
  }, [ids, registry, entities, store.entityDevice]);
  const peopleIds = useMemo(() => trackedPeople(prefs, ids), [prefs, ids]);
  const candidates = useMemo(() => ids.filter((id) => id.startsWith('person.') || isGlassHousePhone(id) || (id.startsWith('device_tracker.') && entities[id]?.attributes.source_type === 'gps')).sort(), [ids, entities]);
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

  // demo house: switching to a "close" mode closes the chosen doors that are open
  const demoMode = demo && modeEntity ? entities[modeEntity]?.state : undefined;
  useEffect(() => {
    if (!demoMode || !prefs.closeOnArm || !(prefs.closeModes ?? DEFAULT_CLOSE_MODES).includes(demoMode as SecurityMode)) return;
    const open = selectedDoors(prefs, doorIds).filter((id) => !['closed', 'closing'].includes(store.get(id)?.state ?? 'closed'));
    if (open.length) callService('cover', 'close_cover', { entity_id: open }).catch(() => {});
    // only when the mode changes, like the real automation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoMode]);

  /** What Home Assistant should have for these settings. */
  const plan = (p: SecurityPrefs, d: DetectionPrefs = detect) => {
    const ppl = trackedPeople(p, ids);
    const detections = detectCameras.map((c) => detectionAutomation(d, c, { security: p, modeEntity, people: ppl })).filter((a): a is Record<string, unknown> => !!a);
    return {
      detections,
      camera: cameraAutomation(p, modeEntity, selectedSwitches(p, found), ppl),
      presence: presenceAutomation(p, modeEntity, ppl),
      lock: lockAutomation(p, modeEntity, selectedLocks(p, lockIds)),
      close: closeAutomation(p, modeEntity, selectedDoors(p, doorIds)),
      guard: scheduleGuard(p, ppl),
    };
  };

  const sync = async (p: SecurityPrefs, d: DetectionPrefs = detect) => {
    if (!live) return;
    const { camera, presence, lock, close, guard, detections } = plan(p, d);
    const put = (id: string, cfg: Record<string, unknown> | null) =>
      cfg ? apiSend('POST', `/api/config/automation/config/${id}`, cfg) : apiSend('DELETE', `/api/config/automation/config/${id}`).catch(() => {});
    await put(CAMERA_AUTOMATION_ID, camera);
    await put(PRESENCE_AUTOMATION_ID, presence);
    await put(LOCK_AUTOMATION_ID, lock);
    await put(CLOSE_AUTOMATION_ID, close);
    // detection alerts: one automation per camera; remove ones no longer wanted
    const detectionIds = detections.map((a) => String(a.id));
    for (const a of detections) await put(String(a.id), a);
    for (const old of (settings.detectionIds ?? []).filter((x) => !detectionIds.includes(x))) await put(old, null);
    update({ detectionIds });
    // alarm schedules pick up (or drop) the "not while someone's home" rule
    for (const s of (settings.schedules ?? []).filter((x) => x.kind === 'alarm' && x.enabled && x.entityId === modeEntity)) {
      await apiSend('POST', `/api/config/automation/config/glass_house_${s.id}`, toAutomation(s, guard));
    }
    return JSON.stringify([camera, presence, lock, guard, detections, close]);
  };

  const apply = async (patch: Partial<SecurityPrefs>, detectPatch?: Partial<DetectionPrefs>) => {
    const next = { ...prefs, ...patch };
    const nextDetect = { ...detect, ...detectPatch };
    update({ security: next, ...(detectPatch ? { detections: nextDetect } : {}) });
    setBusy(true);
    setError(null);
    try {
      const sig = await sync(next, nextDetect);
      if (sig) update({ securitySynced: sig });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // new cameras, people or a new alarm panel change what Home Assistant should have: catch up
  const planned = plan(prefs);
  const want = live && registry ? JSON.stringify([planned.camera, planned.presence, planned.lock, planned.guard, planned.detections, planned.close]) : null;
  const stale = want !== null && want !== settings.securitySynced && (prefs.camerasFollow || prefs.presence || prefs.lockOnArm || !!prefs.closeOnArm || detect.enabled || !!settings.securitySynced);
  useEffect(() => {
    // a save in progress (apply) already sends this — don't send it twice
    if (!stale || busy) return;
    let cancelled = false;
    sync(prefs)
      .then((sig) => !cancelled && sig && update({ securitySynced: sig }))
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale, want, busy]);

  /** Homes with cameras but no alarm panel get a Haus Marks security helper in Home Assistant. */
  const createHelper = async () => {
    setBusy(true);
    setError(null);
    try {
      await sendMessage({ type: 'input_select/create', name: HELPER_NAME, options: SECURITY_MODES, icon: 'mdi:shield-home' });
      await callService('input_select', 'select_option', { entity_id: HELPER_ENTITY, option: 'disarmed' }).catch(() => {});
      sendMessage({ type: 'config/entity_registry/update', entity_id: HELPER_ENTITY, name: HELPER_TITLE }).catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // homes with cameras or locks but no alarm panel get the security mode added automatically
  // (once per session; the button on the Security tab covers a failed attempt)
  const triedHelper = useRef(false);
  const needsHelper = live && !!registry && !modeEntity && (found.length > 0 || lockIds.length > 0 || doorIds.length > 0);
  useEffect(() => {
    if (!needsHelper || triedHelper.current) return;
    triedHelper.current = true;
    createHelper();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsHelper]);

  /** detection alerts: change settings (saved to Home Assistant like the rest) */
  const applyDetect = (patch: Partial<DetectionPrefs>) => apply({}, patch);
  /** a sample notification to one phone, to check it arrives */
  const testAlert = async (target: string) => {
    const cam = detectCameras[0];
    await callService('notify', target, {
      title: cam ? `Person at ${cam.name}` : 'Haus Marks camera alerts',
      message: 'Test from Haus Marks · tap to watch live',
      data: cam ? { image: `/api/camera_proxy/${cam.camera}`, channel: 'Camera alerts', importance: 'high', priority: 'high', ttl: 0, clickAction: `glasshouse://cameras?open=${encodeURIComponent(cam.camera)}`, actions: [{ action: 'URI', title: 'Watch live', uri: `glasshouse://cameras?open=${encodeURIComponent(cam.camera)}` }] } : { channel: 'Camera alerts' },
    });
  };

  return { prefs, apply, live, busy, error, modeEntity, alarm, found, lockIds, doorIds, people, candidates, name, now, createHelper, detect, applyDetect, detectCameras, phones, services, reloadServices: () => setServicesTick((t) => t + 1), servicesLoaded: services !== undefined, testAlert };
}
