/**
 * Schedules made in Glass House (alarm arming, thermostat changes) are saved to Home
 * Assistant as ordinary automations, so they run even when the tablet is asleep or off.
 * Pure: building the automation config and describing a schedule. Tested in tests/schedules.test.mjs.
 */

export type ScheduleKind = 'alarm' | 'climate';

export interface AlarmAction {
  mode: 'disarmed' | 'armed_home' | 'armed_away' | 'armed_night';
  /** only for panels that need a code to arm/disarm */
  code?: string;
}

export interface ClimateAction {
  hvacMode?: string;
  /** single setpoint (heat / cool) */
  temperature?: number;
  /** range (heat_cool / auto) */
  low?: number;
  high?: number;
  fanMode?: string;
}

export interface Schedule {
  id: string;
  kind: ScheduleKind;
  entityId: string;
  enabled: boolean;
  /** "HH:MM", 24-hour */
  time: string;
  /** 0 = Sunday … 6 = Saturday; empty = every day */
  days: number[];
  name?: string;
  alarm?: AlarmAction;
  climate?: ClimateAction;
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const ALARM_SERVICE: Record<AlarmAction['mode'], string> = {
  disarmed: 'alarm_disarm',
  armed_home: 'alarm_arm_home',
  armed_away: 'alarm_arm_away',
  armed_night: 'alarm_arm_night',
};

export const ALARM_LABEL: Record<AlarmAction['mode'], string> = {
  disarmed: 'Off',
  armed_home: 'Home',
  armed_away: 'Away',
  armed_night: 'Night',
};

/** The Home Assistant automation id for a schedule (stable, so saving again updates it). */
export const automationId = (s: Pick<Schedule, 'id'>) => `glass_house_${s.id}`;

export function parseTime(t: string): { h: number; m: number } {
  const [h, m] = t.split(':').map((n) => parseInt(n, 10));
  return { h: Number.isFinite(h) ? Math.min(23, Math.max(0, h)) : 0, m: Number.isFinite(m) ? Math.min(59, Math.max(0, m)) : 0 };
}

export function formatTime(t: string, locale?: string): string {
  const { h, m } = parseTime(t);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(locale ?? [], { hour: 'numeric', minute: '2-digit' });
}

export function describeDays(days: number[]): string {
  const d = [...new Set(days)].sort();
  if (d.length === 0 || d.length === 7) return 'Every day';
  if (d.join() === '1,2,3,4,5') return 'Weekdays';
  if (d.join() === '0,6') return 'Weekends';
  return d.map((i) => DAY_SHORT[i]).join(', ');
}

export function describeAction(s: Schedule, unit = '°'): string {
  if (s.kind === 'alarm') return s.alarm ? (s.alarm.mode === 'disarmed' ? 'Turn alarm off' : `Arm ${ALARM_LABEL[s.alarm.mode]}`) : '';
  const c = s.climate ?? {};
  const parts: string[] = [];
  if (c.hvacMode) parts.push(c.hvacMode === 'off' ? 'Off' : modeLabel(c.hvacMode));
  if (c.low !== undefined && c.high !== undefined) parts.push(`${c.low}–${c.high}${unit}`);
  else if (c.temperature !== undefined) parts.push(`${c.temperature}${unit}`);
  if (c.fanMode) parts.push(`fan ${c.fanMode}`);
  return parts.join(' · ');
}

export function modeLabel(m: string): string {
  return ({ heat_cool: 'Heat & cool', fan_only: 'Fan only', auto: 'Auto', dry: 'Dry', heat: 'Heat', cool: 'Cool', off: 'Off' } as Record<string, string>)[m] ?? m;
}

/** Automation config for Home Assistant's /api/config/automation/config/<id>. */
export function toAutomation(s: Schedule): Record<string, unknown> {
  const { h, m } = parseTime(s.time);
  const at = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
  const days = [...new Set(s.days)].sort();
  const conditions = days.length && days.length < 7 ? [{ condition: 'time', weekday: days.map((d) => WEEKDAYS[d]) }] : [];
  const target = { entity_id: s.entityId };
  const actions: Record<string, unknown>[] = [];
  if (s.kind === 'alarm' && s.alarm) {
    actions.push({ action: `alarm_control_panel.${ALARM_SERVICE[s.alarm.mode]}`, target, ...(s.alarm.code ? { data: { code: s.alarm.code } } : {}) });
  }
  if (s.kind === 'climate' && s.climate) {
    const c = s.climate;
    if (c.hvacMode) actions.push({ action: 'climate.set_hvac_mode', target, data: { hvac_mode: c.hvacMode } });
    if (c.hvacMode !== 'off') {
      if (c.low !== undefined && c.high !== undefined) actions.push({ action: 'climate.set_temperature', target, data: { target_temp_low: c.low, target_temp_high: c.high } });
      else if (c.temperature !== undefined) actions.push({ action: 'climate.set_temperature', target, data: { temperature: c.temperature } });
      if (c.fanMode) actions.push({ action: 'climate.set_fan_mode', target, data: { fan_mode: c.fanMode } });
    }
  }
  return {
    id: automationId(s),
    alias: `Glass House: ${s.name || describeAction(s)} at ${at.slice(0, 5)}`,
    description: `Made in Glass House (${describeDays(s.days)}). Edit it from the app so the two stay in sync.`,
    mode: 'single',
    triggers: [{ trigger: 'time', at }],
    conditions,
    actions,
  };
}

/** Next time a schedule runs after `from` (local time), or null if it never does. */
export function nextRun(s: Pick<Schedule, 'time' | 'days' | 'enabled'>, from: Date): Date | null {
  if (!s.enabled) return null;
  const { h, m } = parseTime(s.time);
  const days = s.days.length ? s.days : [0, 1, 2, 3, 4, 5, 6];
  for (let i = 0; i < 8; i++) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, h, m);
    if (d > from && days.includes(d.getDay())) return d;
  }
  return null;
}
