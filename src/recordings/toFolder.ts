/**
 * Saving new camera recordings into the recordings folder (a NAS share added to Home
 * Assistant's media, usually over Samba). Haus Marks saves one Home Assistant automation per
 * camera: when the camera detects something it runs camera.record into
 *   <folder>/<Camera name>/<yyyy>/<mm>/<dd>/<Camera name>_<yyyymmddHHMMSS>.mp4
 * which is the layout the recordings list (folder.ts) reads back, and keeps recording while
 * the detection lasts. Runs in Home Assistant, so it works with Haus Marks closed.
 * Pure; tested in tests/recordToFolder.test.js.
 */
import type { DetectionCamera, DetectionKind } from '../security/detections.ts';
import { jinjaString } from '../push/push.ts';
import { splitMediaId } from './folder.ts';

export const RECORD_PREFIX = 'glass_house_record_';

export interface SaveToFolderPrefs {
  /** record new clips into the recordings folder */
  enabled: boolean;
  /** detections that start a clip (cameras without any of these use motion) */
  kinds: DetectionKind[];
  /** seconds per clip; a detection that lasts longer keeps adding clips */
  length: number;
  /** only while the camera's Reolink "Record" switch is on (it follows the Security tab) */
  followRecordSwitch: boolean;
  /** start clips about 15 seconds before the detection (keeps the camera's stream open in Home Assistant) */
  before: boolean;
}

export const DEFAULT_SAVE_TO_FOLDER: SaveToFolderPrefs = {
  enabled: true,
  kinds: ['person', 'vehicle', 'animal', 'visitor', 'package'],
  length: 30,
  followRecordSwitch: true,
  before: true,
};

/** what Settings promises: at least this many seconds from before the detection */
export const BEFORE_SECONDS = 15;
/**
 * The lookback that gets them. Home Assistant only has whole stream segments (about 6 s each) to
 * go back by, and spends up to one of them waiting for the next to start, so ask for one more.
 * It keeps 4 finished segments, so much more than this isn't possible.
 */
export const LOOKBACK_BEFORE = BEFORE_SECONDS + 6;
/** lookback without "before", and between clips of one detection so nothing is missed in between */
export const LOOKBACK = 5;
/** a detection that never clears stops adding clips after this many */
export const MAX_CLIPS = 10;
export const CLIP_LENGTHS = [15, 30, 60, 120];

/**
 * Where Home Assistant writes into the chosen folder, e.g. "/media/NAS/Cameras". Null when the
 * folder isn't a local media folder Home Assistant can write to (only "local" is: /media).
 */
export function folderOnDisk(folder: string | null, mediaRoot: string): string | null {
  if (!folder) return null;
  const split = splitMediaId(folder);
  if (!split || split.dir !== 'local') return null;
  const root = (mediaRoot || '/media').replace(/\/+$/, '');
  const path = split.path.replace(/^\/+|\/+$/g, '');
  return path ? `${root}/${path}` : root;
}

/** A camera's name as a folder / file name ("Front Door", never "a/b" or "{{"). */
export function safeName(name: string): string {
  const s = name.replace(/[\\/:*?"<>|{}%#]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s || 'Camera';
}

export const recordAutomationId = (key: string) => RECORD_PREFIX + key.replace(/[^a-z0-9]+/gi, '_').toLowerCase().replace(/^_+|_+$/g, '');

/** The detection sensors that start a clip on this camera. */
export function triggerSensors(p: SaveToFolderPrefs, cam: DetectionCamera): string[] {
  const chosen = p.kinds.map((k) => cam.sensors[k]).filter((s): s is string => !!s);
  if (chosen.length) return [...new Set(chosen)];
  return cam.sensors.motion ? [cam.sensors.motion] : [];
}

/**
 * The automation for one camera, or null when there's nothing to save or nowhere to save it.
 * `recordSwitch` is the camera's Reolink Record switch, if it has one. A `battery` camera's stream
 * can't be kept open (it would never sleep), so it gets no 15 seconds before.
 */
export function recordToFolderAutomation(p: SaveToFolderPrefs, cam: DetectionCamera, base: string | null, recordSwitch?: string, battery = false): Record<string, unknown> | null {
  if (!p.enabled || !base) return null;
  const sensors = triggerSensors(p, cam);
  if (!sensors.length) return null;
  const name = safeName(cam.name);
  const length = Math.max(5, Math.min(600, Math.round(p.length) || DEFAULT_SAVE_TO_FOLDER.length));
  const dir = `${base}/${name}`;
  // rendered by the automation when it runs (camera.record then sees a plain path)
  const filename = `{{ ${jinjaString(dir)} ~ now().strftime('/%Y/%m/%d/') ~ ${jinjaString(name)} ~ now().strftime('_%Y%m%d%H%M%S.mp4') }}`;
  const anyOn = `${JSON.stringify(sensors)} | select('is_state', 'on') | list | count > 0`;
  const before = p.before && !battery;
  const follow = p.followRecordSwitch && recordSwitch;
  return {
    id: recordAutomationId(cam.key),
    alias: `Haus Marks: save ${cam.name} recordings`,
    description:
      `Made in Haus Marks. Records ${cam.name} into ${dir} when it detects something` +
      (follow ? ', while its Record switch is on (it follows the Security tab)' : '') +
      '. Edit it from the app (Settings → Recordings).',
    mode: 'single',
    max_exceeded: 'silent',
    triggers: sensors.map((s) => ({ trigger: 'state', entity_id: s, from: 'off', to: 'on' })),
    conditions: follow ? [{ condition: 'state', entity_id: recordSwitch, state: 'on' }] : [],
    actions: [
      {
        repeat: {
          sequence: [
            // camera.record returns when the clip is finished, so the next one follows straight on
            { action: 'camera.record', target: { entity_id: cam.camera }, data: { filename, duration: length, lookback: before ? `{{ ${LOOKBACK_BEFORE} if repeat.first else ${LOOKBACK} }}` : LOOKBACK } },
          ],
          until: [{ condition: 'template', value_template: `{{ repeat.index >= ${MAX_CLIPS} or not (${anyOn}) }}` }],
        },
      },
    ],
  };
}

/** Each camera's Reolink Record switch, by device id. */
export function recordSwitchByDevice(registry: { entity_id: string; platform?: string; translation_key?: string | null; device_id?: string | null }[] | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of registry ?? []) {
    if (r.platform === 'reolink' && r.device_id && r.entity_id.startsWith('switch.') && r.translation_key === 'record' && !out[r.device_id]) out[r.device_id] = r.entity_id;
  }
  return out;
}

/** Devices of Reolink battery cameras, by device id. */
export function batteryDevices(registry: { entity_id: string; platform?: string; translation_key?: string | null; device_id?: string | null }[] | undefined): Set<string> {
  const out = new Set<string>();
  for (const r of registry ?? []) {
    if (r.platform === 'reolink' && r.device_id && /battery|sleep/.test(`${r.entity_id} ${r.translation_key ?? ''}`)) out.add(r.device_id);
  }
  return out;
}

/**
 * Cameras whose stream Home Assistant has to keep open, so it already has the seconds from
 * before a detection when one comes.
 */
export function camerasToKeepOpen(p: SaveToFolderPrefs, cams: DetectionCamera[], base: string | null, battery: ReadonlySet<string>): string[] {
  if (!p.enabled || !p.before || !base) return [];
  return cams.filter((c) => !battery.has(c.key) && triggerSensors(p, c).length > 0).map((c) => c.camera).sort();
}

/** Every camera's automation (only the ones that do something). */
export function recordToFolderAutomations(
  p: SaveToFolderPrefs,
  cams: DetectionCamera[],
  base: string | null,
  switches: Record<string, string>,
  battery: ReadonlySet<string> = new Set(),
): Record<string, unknown>[] {
  return cams.map((c) => recordToFolderAutomation(p, c, base, switches[c.key], battery.has(c.key))).filter((a): a is Record<string, unknown> => !!a);
}
