/**
 * Push notifications when a Reolink camera detects something (person, vehicle, animal,
 * doorbell visitor, package, motion). Saved to Home Assistant as one automation per camera, so
 * they arrive with Haus Marks closed: to Haus Marks itself on every registered device
 * (target "haus_marks", see push/push.ts), and/or through the Home Assistant app on phones
 * that have it (notify.mobile_app_*, with a snapshot). Tapping one opens that camera's live
 * view in Haus Marks. Pure; tested in tests/detections.test.mjs.
 */
import { alertStates, quietWhileHomeTemplate, type SecurityPrefs } from './automation.ts';
import { HAUS_MARKS_TARGET, jinjaString, pushAction } from '../push/push.ts';

export type DetectionKind = 'person' | 'vehicle' | 'animal' | 'visitor' | 'package' | 'motion';
export const DETECTION_KINDS: DetectionKind[] = ['person', 'vehicle', 'animal', 'visitor', 'package', 'motion'];
export const DETECTION_LABEL: Record<DetectionKind, string> = {
  person: 'Person',
  vehicle: 'Vehicle',
  animal: 'Animal',
  visitor: 'Doorbell',
  package: 'Package',
  motion: 'Motion',
};
/** how the notification reads: "<label> at Front Door" */
const HEADLINE: Record<DetectionKind, string> = {
  person: 'Person at',
  vehicle: 'Vehicle at',
  animal: 'Animal at',
  visitor: "Someone's at",
  package: 'Package at',
  motion: 'Motion at',
};

/** Reolink binary sensor translation keys (and entity id endings) → kind */
const KEYS: Record<string, DetectionKind> = {
  person: 'person',
  vehicle: 'vehicle',
  pet: 'animal',
  animal: 'animal',
  dog_cat: 'animal',
  visitor: 'visitor',
  package: 'package',
  motion: 'motion',
};

export const DETECT_PREFIX = 'glass_house_detect_';

export interface DetectionPrefs {
  enabled: boolean;
  kinds: DetectionKind[];
  /** camera keys (see DetectionCamera.key); null = every camera */
  cameras: string[] | null;
  /** "haus_marks" (every Haus Marks device) and/or notify services, e.g. "mobile_app_pixel_9" */
  targets: string[];
  /** only while cameras are on per the Security tab (armed mode, nobody home if phone locations are on) */
  onlyWhenArmed: boolean;
  /** quiet time per camera after an alert, seconds */
  cooldown: number;
}

export const DEFAULT_DETECTIONS: DetectionPrefs = {
  enabled: false,
  kinds: ['person', 'vehicle', 'visitor', 'package'],
  cameras: null,
  targets: [],
  onlyWhenArmed: true,
  cooldown: 60,
};

export interface DetectionCamera {
  /** device id, or the entity-name stem without a device */
  key: string;
  name: string;
  /** camera entity for the snapshot and for opening live view */
  camera: string;
  sensors: Partial<Record<DetectionKind, string>>;
}

type Reg = { entity_id: string; platform?: string; translation_key?: string | null; device_id?: string | null };

const stemOf = (id: string, suffix: string) => id.slice(id.indexOf('.') + 1, id.length - suffix.length);

/**
 * Reolink detection sensors grouped by camera. `cameraFor(key)` picks the camera entity used
 * for the picture (Haus Marks passes its live-stream choice).
 */
export function findDetectionCameras(
  entityIds: string[],
  registry: Reg[] | undefined,
  names: (id: string) => string,
  cameraFor: (deviceOrStem: string, byDevice: boolean) => string | undefined,
): DetectionCamera[] {
  const groups = new Map<string, DetectionCamera & { byDevice: boolean }>();
  const add = (key: string, byDevice: boolean, kind: DetectionKind, entityId: string, name: string) => {
    const g = groups.get(key) ?? { key, name, camera: '', sensors: {}, byDevice };
    if (!g.sensors[kind]) g.sensors[kind] = entityId;
    groups.set(key, g);
  };
  const regIds = new Set<string>();
  for (const r of registry ?? []) {
    if (r.platform !== 'reolink' || !r.entity_id.startsWith('binary_sensor.')) continue;
    const kind = r.translation_key ? KEYS[r.translation_key] : undefined;
    if (!kind) continue;
    regIds.add(r.entity_id);
    const suffix = Object.keys(KEYS).find((k) => r.entity_id.endsWith(`_${k}`));
    const stem = suffix ? stemOf(r.entity_id, `_${suffix}`) : r.entity_id;
    add(r.device_id ?? `stem:${stem}`, !!r.device_id, kind, r.entity_id, stem);
  }
  // without a registry (demo, older Home Assistant): go by entity id
  if (!registry?.length) {
    for (const id of entityIds) {
      if (!id.startsWith('binary_sensor.')) continue;
      const suffix = Object.keys(KEYS).find((k) => id.endsWith(`_${k}`));
      if (!suffix) continue;
      const stem = stemOf(id, `_${suffix}`);
      // only cameras: a matching camera entity must exist
      if (!entityIds.some((e) => e.startsWith(`camera.${stem}`))) continue;
      add(`stem:${stem}`, false, KEYS[suffix], id, stem);
    }
  }
  const out: DetectionCamera[] = [];
  for (const g of groups.values()) {
    const camera = cameraFor(g.byDevice ? g.key : g.key.slice('stem:'.length), g.byDevice);
    if (!camera) continue;
    out.push({ key: g.key, name: names(camera).replace(/\s+(fluent|clear|snapshots?(\s+(fluent|clear))?)$/i, '') || g.name, camera, sensors: g.sensors });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export const detectAutomationId = (key: string) => DETECT_PREFIX + key.replace(/[^a-z0-9]+/gi, '_').toLowerCase().replace(/^_+|_+$/g, '');

export const cameraDeepLink = (camera: string) => `glasshouse://cameras?open=${encodeURIComponent(camera)}`;

/**
 * The automation for one camera, or null when it wouldn't send anything. `armed` decides
 * "only when armed": the security mode entity and, if phone locations are on, the people.
 */
export function detectionAutomation(
  d: DetectionPrefs,
  cam: DetectionCamera,
  armed: { security: SecurityPrefs; modeEntity: string; people: string[] },
): Record<string, unknown> | null {
  if (!d.enabled || !d.targets.length) return null;
  if (d.cameras !== null && !d.cameras.includes(cam.key)) return null;
  const kinds = d.kinds.filter((k) => cam.sensors[k]);
  if (!kinds.length) return null;

  const tests: string[] = [];
  if (d.onlyWhenArmed && armed.modeEntity) tests.push(`states(${JSON.stringify(armed.modeEntity)}) in ${JSON.stringify(alertStates(armed.security.alertModes))}`);
  if (d.onlyWhenArmed && armed.modeEntity && armed.security.presence && armed.people.length) tests.push(`not ${quietWhileHomeTemplate(armed.modeEntity, armed.people)}`);

  const link = cameraDeepLink(cam.camera);
  const heads = JSON.stringify(Object.fromEntries(kinds.map((k) => [k, HEADLINE[k]])));
  const headline = `{{ ${heads}[trigger.id] }} ${cam.name}`;
  const toHausMarks = d.targets.includes(HAUS_MARKS_TARGET);
  return {
    id: detectAutomationId(cam.key),
    alias: `Haus Marks: ${cam.name} detection alerts`,
    description: `Made in Haus Marks. Sends a push notification when ${cam.name} detects ${kinds.map((k) => DETECTION_LABEL[k].toLowerCase()).join(', ')}. Edit it from the app.`,
    // one alert, then quiet for the cool-down (further detections in that time are dropped)
    mode: 'single',
    max_exceeded: 'silent',
    triggers: kinds.map((k) => ({ trigger: 'state', entity_id: cam.sensors[k], from: 'off', to: 'on', id: k })),
    conditions: tests.length ? [{ condition: 'template', value_template: `{{ ${tests.join(' and ')} }}` }] : [],
    actions: [
      ...(toHausMarks
        ? [
            pushAction({
              title: `${heads}[trigger.id] ~ ' ' ~ ${jinjaString(cam.name)}`,
              body: `now().strftime('%-I:%M %p') ~ ' · tap to watch live'`,
              link,
              tag: `glass-house-${cam.key}`,
            }),
          ]
        : []),
      ...d.targets.filter((t) => t !== HAUS_MARKS_TARGET).map((t) => ({
        action: `notify.${t}`,
        continue_on_error: true,
        data: {
          title: headline,
          message: "{{ now().strftime('%-I:%M %p') }} · tap to watch live",
          data: {
            image: `/api/camera_proxy/${cam.camera}`,
            tag: `glass-house-${cam.key}`,
            group: 'glass-house-cameras',
            channel: 'Camera alerts',
            importance: 'high',
            priority: 'high',
            ttl: 0,
            clickAction: link,
            url: link,
            actions: [{ action: 'URI', title: 'Watch live', uri: link }],
          },
        },
      })),
      ...(d.cooldown > 0 ? [{ delay: { seconds: Math.round(d.cooldown) } }] : []),
    ],
  };
}

/** Phones that can get notifications: Home Assistant app notify services. */
export function notifyTargets(services: Record<string, Record<string, unknown>> | undefined): string[] {
  return Object.keys(services?.notify ?? {})
    .filter((s) => s.startsWith('mobile_app_'))
    .sort();
}

export const targetName = (service: string) =>
  service
    .replace(/^mobile_app_/, '')
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
