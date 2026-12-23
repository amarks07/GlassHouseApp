import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { cameraInfos } from '@/ha/cameras';
import { domainOf } from '@/ha/format';
import { useHass } from '@/ha/HomeAssistantProvider';
import { findDetectionCameras } from '@/security/detections';
import { useSettings } from '@/state/settings';
import { canStream, streamEntityFor } from '@/widgets/cameraStreams';
import { DEFAULT_RECORDINGS, type RecordingsPrefs } from './prefs';
import { batteryDevices, camerasToKeepOpen, DEFAULT_SAVE_TO_FOLDER, folderOnDisk, recordSwitchByDevice, recordToFolderAutomations, type SaveToFolderPrefs } from './toFolder';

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
    const all = cameraInfos(entities, store.entityDevice);
    const online = new Set(all.filter((c) => c.available).map((c) => c.device ?? c.id));
    // a camera that's offline as a whole keeps the stream it had, instead of swapping to another and back
    const infos = all.map((c) => (online.has(c.device ?? c.id) ? c : { ...c, available: true }));
    const cameraFor = (key: string, byDevice: boolean) => {
      const first = byDevice ? infos.find((c) => c.device === key)?.id : infos.find((c) => c.id.startsWith(`camera.${key}`))?.id;
      // saved clips are kept, so record the camera's high-resolution stream when it has one
      return first ? streamEntityFor(first, infos, 'clear') : undefined;
    };
    const nameOf = (id: string) => String(entities[id]?.attributes.friendly_name ?? id.split('.')[1]);
    return findDetectionCameras(Object.keys(entities), registry, nameOf, cameraFor);
     
  }, [fingerprint, registry, store]);

  const switches = useMemo(() => recordSwitchByDevice(registry), [registry]);
  const battery = useMemo(() => batteryDevices(registry), [registry]);
  const automations = useMemo(() => recordToFolderAutomations(save, cams, base, switches, battery), [save, cams, base, switches, battery]);
  const keepOpen = useMemo(
    // (a snapshot-only camera has no stream to keep open)
    () => camerasToKeepOpen(save, cams, base, battery).filter((id) => canStream(store.getAll()[id]?.attributes.supported_features)),
    [save, cams, base, battery, store],
  );
  const batteryCams = useMemo(() => cams.filter((c) => battery.has(c.key)).map((c) => c.name), [cams, battery]);
  const sig = JSON.stringify(automations);
  return { live, ready: live && (!active || registry !== undefined), save, base, folder: rec.folder, cams, automations, sig, synced: settings.recordToFolderSynced, keepOpen, batteryCams, streams: settings.recordStreams };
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

  useKeepStreamsOpen();
  return null;
}

/** how often to check the streams are still open (Home Assistant drops them when Reolink reloads) */
const REOPEN_MS = 10 * 60_000;

/**
 * Keeps the recorded cameras' streams open in Home Assistant (its "Preload camera stream"), which
 * is where the seconds before a detection come from. Turning the preference on doesn't open the
 * stream until Home Assistant restarts, so this opens it too. Only cameras turned on here are
 * turned off again.
 */
function useKeepStreamsOpen() {
  const { update, loaded } = useSettings();
  const { sendMessage } = useHass();
  const { ready, save, base, cams, keepOpen, streams } = useRecordToFolder();
  const latest = useRef(streams);
  const wantedNow = useRef(keepOpen);
  const busy = useRef(false);
  const [round, setRound] = useState(0);
  const wanted = save.enabled && save.before && !!base;
  // no cameras yet (still loading) isn't a reason to turn anything off
  const go = loaded && ready && (wanted ? cams.length > 0 : !!streams?.ids.length);

  useEffect(() => {
    latest.current = streams;
    wantedNow.current = keepOpen;
  }, [streams, keepOpen]);

  useEffect(() => {
    if (!go || !wanted) return;
    const t = setInterval(() => setRound((n) => n + 1), REOPEN_MS);
    return () => clearInterval(t);
  }, [go, wanted]);

  useEffect(() => {
    if (!go || busy.current) return;
    const run = async () => {
      busy.current = true;
      const was = latest.current;
      const ours = new Set(was?.ids);
      let error: string | undefined;
      for (const id of keepOpen) {
        try {
          const prefs = await sendMessage<{ preload_stream?: boolean }>({ type: 'camera/get_prefs', entity_id: id });
          if (!prefs.preload_stream) {
            await sendMessage({ type: 'camera/update_prefs', entity_id: id, preload_stream: true });
            ours.add(id);
          }
        } catch (e) {
          error = messageOf(e);
          continue;
        }
        // (fails while the camera is offline; tried again when it's back)
        await sendMessage({ type: 'camera/stream', entity_id: id, format: 'hls' }).catch(() => {});
      }
      for (const id of [...ours].filter((x) => !keepOpen.includes(x))) {
        try {
          await sendMessage({ type: 'camera/update_prefs', entity_id: id, preload_stream: false });
          ours.delete(id);
        } catch (e) {
          error = messageOf(e);
        }
      }
      busy.current = false;
      const ids = [...ours].sort();
      if (!was || ids.join() !== was.ids.join() || error !== was.error) update({ recordStreams: { ids, ...(error ? { error } : {}) } });
      // settings changed meanwhile: go again
      if (wantedNow.current !== keepOpen) setRound((n) => n + 1);
    };
    run();
    // `cams` changes when a camera goes offline or comes back
  }, [go, keepOpen, cams, round, sendMessage, update]);
}

const messageOf = (e: unknown) => (e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e));
