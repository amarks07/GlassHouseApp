/**
 * Schedules made in Haus Marks (alarm arming, thermostat changes, turning lights and plugs on/off) are saved to Home
 * Assistant as ordinary automations, so they run even when the tablet is asleep or off. Each
 * automation carries the schedule itself (in `variables`), so every phone and tablet signed in
 * to the same Home Assistant reads the same list back: Home Assistant is the shared copy.
 * Pure: building the automation config and describing a schedule. Tested in tests/schedules.test.mjs.
 */

export type ScheduleKind = 'alarm' | 'climate' | 'power';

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

export interface PowerAction {
  on: boolean;
  /** lights only: brightness when turning on, 1–100 */
  brightness?: number;
}

/** Devices that can have on/off schedules from their menu. */
export const POWER_DOMAINS = ['light', 'switch', 'fan', 'input_boolean'] as const;
export const canSchedulePower = (entityId: string) => (POWER_DOMAINS as readonly string[]).includes(entityId.split('.')[0]);

/** The key a room-wide light schedule is filed under (several lights, no HA group). */
export const groupKey = (ids: string[]) => `lights:${[...ids].sort().join(',')}`;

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
  power?: PowerAction;
  /** the device's name when the schedule was saved, so it reads well in Home Assistant */
  device?: string;
  /** several devices at once (a room's lights); `entityId` is then their groupKey() */
  targets?: string[];
  /** part of the Night schedule (shown on its own card, not in the schedule list) */
  group?: 'night';
  /** only act when the alarm / security mode is currently one of these */
  onlyFrom?: AlarmAction['mode'][];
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
  if (s.kind === 'power') return s.power ? (s.power.on ? `Turn on${s.power.brightness !== undefined ? ` at ${s.power.brightness}%` : ''}` : 'Turn off') : '';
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
export function toAutomation(s: Schedule, guard?: { awayOnlyWhenEmpty?: string }): Record<string, unknown> {
  const { h, m } = parseTime(s.time);
  const at = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
  const days = [...new Set(s.days)].sort();
  const conditions: Record<string, unknown>[] = days.length && days.length < 7 ? [{ condition: 'time', weekday: days.map((d) => WEEKDAYS[d]) }] : [];
  // with phone locations on, arming Away waits until nobody is home
  if (s.kind === 'alarm' && s.alarm?.mode === 'armed_away' && guard?.awayOnlyWhenEmpty) conditions.push({ condition: 'template', value_template: guard.awayOnlyWhenEmpty });
  if (s.onlyFrom?.length) conditions.push({ condition: 'state', entity_id: s.entityId, state: s.onlyFrom });
  const target = { entity_id: s.targets?.length ? s.targets : s.entityId };
  const actions: Record<string, unknown>[] = [];
  if (s.kind === 'alarm' && s.alarm && s.entityId.startsWith('input_select.')) {
    // the Haus Marks security helper (homes with cameras but no alarm panel)
    actions.push({ action: 'input_select.select_option', target, data: { option: s.alarm.mode } });
  } else if (s.kind === 'alarm' && s.alarm) {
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
  if (s.kind === 'power' && s.power) {
    const ids = s.targets?.length ? s.targets : [s.entityId];
    const domains = [...new Set(ids.map((i) => i.split('.')[0]))];
    const service = s.power.on ? 'turn_on' : 'turn_off';
    if (domains.length === 1 && domains[0] === 'light' && s.power.on && s.power.brightness !== undefined) {
      actions.push({ action: 'light.turn_on', target, data: { brightness_pct: Math.min(100, Math.max(1, Math.round(s.power.brightness))) } });
    } else {
      actions.push({ action: `${domains.length === 1 ? domains[0] : 'homeassistant'}.${service}`, target });
    }
  }
  // what the app reads back on every device; `enabled` lives on the trigger instead
  const { enabled: _enabled, ...stored } = s;
  return {
    id: automationId(s),
    alias: `Haus Marks: ${s.device ? `${s.device} · ` : ''}${s.name || describeAction(s)} at ${at.slice(0, 5)}`,
    description: `Made in Haus Marks (${describeDays(s.days)}). Edit it from the app so the two stay in sync.`,
    mode: 'single',
    triggers: [{ trigger: 'time', at, ...(s.enabled ? {} : { enabled: false }) }],
    conditions,
    actions,
    variables: { [SCHEDULE_VAR]: stored },
  };
}

/** Where an automation keeps its schedule (see toAutomation). */
export const SCHEDULE_VAR = 'haus_marks_schedule';
export const AUTOMATION_PREFIX = 'glass_house_';

const KINDS: ScheduleKind[] = ['alarm', 'climate', 'power'];

/**
 * Read a schedule back from a Home Assistant automation config. Returns null for automations
 * Haus Marks didn't make as a schedule (e.g. close-the-garage-when-armed). It's off when its
 * trigger is disabled, or when someone turned the automation itself off in Home Assistant.
 */
export function scheduleFromAutomation(config: unknown, automationState?: string): Schedule | null {
  if (!config || typeof config !== 'object') return null;
  const c = config as { id?: unknown; variables?: Record<string, unknown>; triggers?: unknown; trigger?: unknown };
  const raw = c.variables?.[SCHEDULE_VAR] as Partial<Schedule> | undefined;
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'string' || typeof raw.entityId !== 'string' || typeof raw.time !== 'string' || !KINDS.includes(raw.kind as ScheduleKind)) return null;
  if (typeof c.id === 'string' && c.id !== automationId(raw as Schedule)) return null;
  const triggers = (Array.isArray(c.triggers) ? c.triggers : Array.isArray(c.trigger) ? c.trigger : []) as { enabled?: boolean }[];
  const triggerOn = triggers.length > 0 && triggers[0].enabled !== false;
  return {
    ...(raw as Schedule),
    days: Array.isArray(raw.days) ? raw.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [],
    enabled: triggerOn && automationState !== 'off',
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

export interface DaySegment {
  /** minutes since midnight */
  start: number;
  end: number;
  /** the schedule in effect (null = nothing scheduled yet; the thermostat keeps whatever it had) */
  schedule: Schedule | null;
}

const minutesOf = (t: string) => {
  const { h, m } = parseTime(t);
  return h * 60 + m;
};
const runsOn = (s: Schedule, day: number) => s.days.length === 0 || s.days.includes(day);

/**
 * What the schedules do over one day (0 = Sunday): consecutive periods, each held by the
 * schedule that last ran. The morning carries over whatever ran last on an earlier day.
 */
export function dayProfile(schedules: Schedule[], day: number): DaySegment[] {
  const on = schedules.filter((s) => s.enabled);
  const today = on.filter((s) => runsOn(s, day)).sort((a, b) => minutesOf(a.time) - minutesOf(b.time));
  let carry: Schedule | null = null;
  for (let back = 1; back <= 7 && !carry; back++) {
    const d = (day - back + 7) % 7;
    const prev = on.filter((s) => runsOn(s, d)).sort((a, b) => minutesOf(a.time) - minutesOf(b.time));
    carry = prev[prev.length - 1] ?? null;
  }
  const out: DaySegment[] = [];
  let cursor = 0;
  let current = carry;
  for (const s of today) {
    const t = minutesOf(s.time);
    if (t > cursor) out.push({ start: cursor, end: t, schedule: current });
    cursor = t;
    current = s;
  }
  out.push({ start: cursor, end: 24 * 60, schedule: current });
  return out.filter((x) => x.end > x.start);
}

/**
 * A typical day for a thermostat: comfortable when you wake and get home, saving energy while
 * you're out and cooler at night (warmer when cooling). Returns new schedules to save.
 */
export function dailyPlan(base: { entityId: string; mode: string; comfort: number; days: number[]; idFor: (i: number) => string }): Schedule[] {
  const cooling = base.mode === 'cool';
  const away = cooling ? base.comfort + 6 : base.comfort - 6;
  const night = cooling ? base.comfort + 3 : base.comfort - 4;
  const steps: [string, string, number][] = [
    ['Wake', '06:30', base.comfort],
    ['Leave', '08:30', away],
    ['Return', '17:30', base.comfort],
    ['Sleep', '22:00', night],
  ];
  return steps.map(([name, time, temperature], i) => ({
    id: base.idFor(i),
    kind: 'climate',
    entityId: base.entityId,
    enabled: true,
    time,
    days: base.days,
    name,
    climate: { hvacMode: base.mode, temperature },
  }));
}

/** The Night schedule: arm Night at bedtime, switch to `morning` at wake-up. */
export interface NightPlan {
  enabled: boolean;
  /** "HH:MM" */
  start: string;
  end: string;
  /** nights it starts on; empty = every night */
  days: number[];
  morning: 'armed_home' | 'disarmed';
  code?: string;
}
export const DEFAULT_NIGHT: NightPlan = { enabled: false, start: '22:30', end: '06:30', days: [], morning: 'armed_home' };

const toMin = (t: string) => {
  const { h, m } = parseTime(t);
  return h * 60 + m;
};

/**
 * The two schedules behind a Night plan. Bedtime arms Night unless the house is set to
 * Away; wake-up only switches back if it's still Night (so a change made by hand
 * overnight isn't undone). When wake-up is after midnight it runs the following morning.
 */
export function nightSchedules(entityId: string, plan: NightPlan): [Schedule, Schedule] {
  const slug = entityId.replace(/[^a-z0-9]+/gi, '_');
  const nextDay = toMin(plan.end) <= toMin(plan.start);
  const days = [...new Set(plan.days)].sort();
  const endDays = nextDay ? days.map((d) => (d + 1) % 7) : days;
  const code = plan.code ? { code: plan.code } : {};
  return [
    {
      id: `night_start_${slug}`,
      kind: 'alarm',
      entityId,
      enabled: plan.enabled,
      time: plan.start,
      days,
      name: 'Night: bedtime',
      group: 'night',
      alarm: { mode: 'armed_night', ...code },
      onlyFrom: ['disarmed', 'armed_home'],
    },
    {
      id: `night_end_${slug}`,
      kind: 'alarm',
      entityId,
      enabled: plan.enabled,
      time: plan.end,
      days: endDays,
      name: 'Night: wake-up',
      group: 'night',
      alarm: { mode: plan.morning, ...code },
      onlyFrom: ['armed_night'],
    },
  ];
}

/** Read the plan back from its two schedules (or the defaults). */
export function nightPlanFrom(list: Schedule[]): NightPlan {
  const start = list.find((s) => s.id.startsWith('night_start_'));
  const end = list.find((s) => s.id.startsWith('night_end_'));
  if (!start || !end) return DEFAULT_NIGHT;
  return {
    enabled: start.enabled,
    start: start.time,
    end: end.time,
    days: start.days,
    morning: end.alarm?.mode === 'disarmed' ? 'disarmed' : 'armed_home',
    code: start.alarm?.code,
  };
}
