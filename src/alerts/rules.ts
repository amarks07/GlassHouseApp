// Pure logic for pop-up alerts and the presence chime (no React Native imports; unit-tested in tests/).

export type AlertAction = 'camera' | 'alert';

export interface AlertRule {
  id: string;
  enabled: boolean;
  name: string;
  /** what kind of rule this started as — only used for icons and hints */
  preset: 'doorbell' | 'appliance' | 'motion' | 'custom';
  /** entity to watch */
  entityId: string;
  /** fire when the state becomes this ('*' = any change, used for event.* entities) */
  to: string;
  /** optional: only when coming from this state (e.g. "running" → "off") */
  from?: string;
  action: AlertAction;
  /** camera to show for action 'camera' */
  cameraId?: string;
  /** text for action 'alert' (defaults to the rule name) */
  message?: string;
  chime: boolean;
  /** close the pop-up automatically after this many seconds (0 = stay open) */
  autoCloseSec: number;
}

export const ALERT_PRESETS: Record<AlertRule['preset'], { name: string; to: string; from?: string; action: AlertAction; hint: string; domains: string[] }> = {
  doorbell: {
    name: 'Doorbell',
    to: '*',
    action: 'camera',
    hint: 'Pick the doorbell (an event.* entity, or a binary sensor that turns on) and the camera to show.',
    domains: ['event', 'binary_sensor', 'button', 'input_button'],
  },
  appliance: {
    name: 'Washer finished',
    to: 'off',
    from: 'on',
    action: 'alert',
    hint: 'Pick the appliance sensor and the state it changes to when the cycle ends (often running → off, or a status that becomes "complete").',
    domains: ['binary_sensor', 'sensor', 'switch', 'input_boolean', 'select', 'input_select'],
  },
  motion: {
    name: 'Motion at the front door',
    to: 'on',
    action: 'camera',
    hint: 'Pick a motion or person sensor and the camera to show.',
    domains: ['binary_sensor'],
  },
  custom: {
    name: 'Custom alert',
    to: 'on',
    action: 'alert',
    hint: 'Watch any entity and react when it changes to a state.',
    domains: [],
  },
};

const IGNORED = new Set(['unavailable', 'unknown']);

/** Does a state change from `prev` to `next` trigger this rule? */
export function ruleFires(rule: Pick<AlertRule, 'enabled' | 'to' | 'from'>, prev: string | undefined, next: string | undefined): boolean {
  if (!rule.enabled || prev === undefined || next === undefined || prev === next) return false;
  if (IGNORED.has(next) || IGNORED.has(prev)) return false; // reconnects and restarts aren't events
  if (rule.from && rule.from.trim() && prev.toLowerCase() !== rule.from.trim().toLowerCase()) return false;
  if (rule.to === '*' || rule.to.trim() === '') return true;
  return next.toLowerCase() === rule.to.trim().toLowerCase();
}

/** Is `now` inside the quiet hours window [startHour, endHour)? Handles windows across midnight. */
export function inQuietHours(now: Date, startHour: number, endHour: number): boolean {
  if (startHour === endHour) return false;
  const h = now.getHours() + now.getMinutes() / 60;
  return startHour < endHour ? h >= startHour && h < endHour : h >= startHour || h < endHour;
}

/**
 * Fraction of pixels that changed between two grayscale frames (same size), counting a
 * pixel as changed when it moved more than `pixelDelta` levels. Global brightness shifts
 * (lights turning on, auto-exposure) are cancelled by comparing against the mean change.
 */
export function changedFraction(prev: ArrayLike<number>, cur: ArrayLike<number>, pixelDelta = 28): number {
  const n = Math.min(prev.length, cur.length);
  if (!n) return 0;
  let shift = 0;
  for (let i = 0; i < n; i++) shift += cur[i] - prev[i];
  shift /= n;
  let changed = 0;
  for (let i = 0; i < n; i++) if (Math.abs(cur[i] - prev[i] - shift) > pixelDelta) changed++;
  return changed / n;
}

/** RGBA bytes → grayscale levels. */
export function toGray(rgba: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(Math.floor(rgba.length / 4));
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (rgba[i] * 299 + rgba[i + 1] * 587 + rgba[i + 2] * 114) / 1000;
  return out;
}
