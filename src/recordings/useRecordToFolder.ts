import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { cameraInfos } from '@/ha/cameras';
import { domainOf } from '@/ha/format';
import { useHass } from '@/ha/HomeAssistantProvider';
import { findDetectionCameras } from '@/security/detections';
import { useSettings } from '@/state/settings';
import { streamEntityFor } from '@/widgets/cameraStreams';
import { DEFAULT_RECORDINGS, type RecordingsPrefs } from './prefs';
import { DEFAULT_SAVE_TO_FOLDER, folderOnDisk, recordSwitchByDevice, recordToFolderAutomations, type SaveToFolderPrefs } from './toFolder';

type RegistryEntry = { entity_id: string; platform?: string; translation_key?: string | null; device_id?: string | null };

/**
 * Settings → Recordings "Save new recordings" and the Home Assistant automations they make
 * (one per camera, see toFolder.ts). Watches only cameras and binary sensors, not every entity.
 */
export function useRecordToFolder() {
  const { settings } = useSettings();
  const { status, sendMessage, store } = useHass();
  const live = status === 'connected';
  const rec: RecordingsPrefs = { ...DEFAULT_RECORDINGS, ...settings.recordings };
  const saveSig = JSON.stringify(rec.save ?? {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const save: SaveToFolderPrefs = useMemo(() => ({ ...DEFAULT_SAVE_TO_FOLDER, ...rec.save }), [saveSig]);
  const base = folderOnDisk(rec.folder, rec.mediaRoot);
  const [registry, setRegistry] = useState<RegistryEntry[] | undefined>(undefined);
  // (nothing to watch until saving is on, a folder is chosen and Home Assistant is connected)
  const active = live && save.enabled && !!base;

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    sendMessage<RegistryEntry[]>({ type: 'config/entity_registry/list' })
      .then((r) => !cancelled && setRegistry(r))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [active, sendMessage]);

  // re-plan only when cameras or detection sensors come, go, rename or change availability
  const fingerprint = useSyncExternalStore(store.subscribe, () => (active ? camerasFingerprint(store.getAll()) : ''), () => '');
  const cams = useMemo(() => {
    if (!registry || !fingerprint) return [];
    const entities = store.getAll();
    const infos = cameraInfos(entities, store.entityDevice);
    const cameraFor = (key: string, byDevice: boolean) => {
      const first = byDevice ? infos.find((c) => c.device === key)?.id : infos.find((c) => c.id.startsWith(`camera.${key}`))?.id;
      // saved clips are kept, so record the camera's high-resolution stream when it has one
      return first ? streamEntityFor(first, infos, 'clear') : undefined;
    };
    const nameOf = (id: string) => String(entities[id]?.attributes.friendly_name ?? id.split('.')[1]);
    return findDetectionCameras(Object.keys(entities), registry, nameOf, cameraFor);
     
  }, [fingerprint, registry, store]);

  const switches = useMemo(() => recordSwitchByDevice(registry), [registry]);
  const automations = useMemo(() => recordToFolderAutomations(save, cams, base, switches), [save, cams, base, switches]);
  const sig = JSON.stringify(automations);
  return { live, ready: live && (!active || registry !== undefined), save, base, folder: rec.folder, cams, automations, sig, synced: settings.recordToFolderSynced };
}

type Entities = Record<string, { entity_id: string; state: string; attributes: Record<string, unknown> }>;
const fingerprints = new WeakMap<Entities, string>();

/** Cameras and binary sensors, as one string; worked out once per entity snapshot. */
function camerasFingerprint(entities: Entities): string {
  const known = fingerprints.get(entities);
  if (known !== undefined) return known;
  const parts: string[] = [];
  for (const e of Object.values(entities)) {
    const d = domainOf(e.entity_id);
    if (d === 'camera') parts.push(`${e.entity_id}|${e.state === 'unavailable' ? 0 : 1}|${String(e.attributes.supported_features ?? '')}|${String(e.attributes.friendly_name ?? '')}`);
    else if (d === 'binary_sensor') parts.push(e.entity_id);
  }
  const out = parts.sort().join(',');
  fingerprints.set(entities, out);
  return out;
}

/**
 * Keeps Home Assistant's "save recordings" automations in step with the settings: saves them
 * when the settings or cameras change, and removes ones no longer wanted. Mounted once.
 */
export function RecordToFolderSync() {
  const { update, loaded } = useSettings();
  const { apiSend } = useHass();
  const { ready, automations, sig, synced } = useRecordToFolder();
  const busy = useRef(false);
  // nothing to do when never set up, or already saved as it is
  const stale = loaded && ready && (synced ? synced.sig !== sig || !!synced.error : automations.length > 0);

  useEffect(() => {
    if (!stale || busy.current) return;
    let cancelled = false;
    const run = async () => {
      busy.current = true;
      const ids = automations.map((a) => String(a.id));
      try {
        for (const a of automations) await apiSend('POST', `/api/config/automation/config/${String(a.id)}`, a);
        for (const old of (synced?.ids ?? []).filter((x) => !ids.includes(x))) await apiSend('DELETE', `/api/config/automation/config/${old}`).catch(() => {});
        if (!cancelled) update({ recordToFolderSynced: { ids, sig } });
      } catch (e) {
        if (!cancelled) update({ recordToFolderSynced: { ids: [...new Set([...(synced?.ids ?? []), ...ids])], sig, error: e instanceof Error ? e.message : String(e) } });
      } finally {
        busy.current = false;
      }
    };
    run();
    return () => {
      cancelled = true;
    };
    // retry an error only when the settings change, Home Assistant reconnects, or on "Try again"
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, ready, loaded, synced?.sig === 'retry']);

  return null;
}
