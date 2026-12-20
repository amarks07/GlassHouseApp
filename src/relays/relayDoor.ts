/**
 * Doors built from relays and sensors: a garage opener wired to a Z-Wave / Zigbee relay, a gate
 * with separate open and close relays, a door strike held open by a relay, each read back from
 * a contact or tilt sensor.
 *
 * Haus Marks saves each one to Home Assistant as a template cover (Settings → Devices & services
 * → Helpers → Template → Cover), so it is an ordinary `cover.*` everywhere: dashboards, the
 * Security tab, garage automation, Home Assistant's own automations and voice assistants. It keeps
 * working when the hub is off.
 *
 * Pure (no React Native): builds the template cover options, reads them back, and works out the
 * door's state the same way the template does. Tested in tests/relays.test.mjs.
 */

/**
 * pulse – one relay pressed briefly; the same press opens and closes (most garage openers)
 * pair  – an open relay and a close relay, each pressed briefly (gates, some motors), maybe a stop relay
 * hold  – the relay stays on while the door is open (door strikes, magnetic locks, valves)
 */
export type RelayMode = 'pulse' | 'pair' | 'hold';

/** Home Assistant cover device classes we offer ('' = none) */
export type DoorKind = 'garage' | 'gate' | 'door' | 'shutter' | '';

export interface RelayDoorConfig {
  name: string;
  kind: DoorKind;
  mode: RelayMode;
  /** the relay that opens (pair), or the only relay (pulse / hold) */
  relay: string;
  /** pair: the relay that closes */
  closeRelay?: string;
  /** pair: optional relay that stops the door */
  stopRelay?: string;
  /** how long a pulse holds the relay on (switches, lights, input_booleans) */
  pulseMs: number;
  /** contact / tilt sensor that says whether the door is closed ('' = none) */
  sensor: string;
  /** the sensor's state when the door is closed, e.g. "off" for a door/garage_door contact sensor */
  closedState: string;
  /** optional second sensor at the fully open position (shows opening / closing) */
  openSensor?: string;
  /** that sensor's state when the door is fully open */
  openState?: string;
}

export type DoorState = 'open' | 'closed' | 'opening' | 'closing' | 'unknown';

/** Entities that can drive a relay. */
export const RELAY_DOMAINS = ['switch', 'light', 'input_boolean', 'button', 'input_button', 'script'];
/** Relays that can stay on (hold mode needs an on/off state). */
export const HOLD_DOMAINS = ['switch', 'light', 'input_boolean'];
/** Entities that can report the door's position. */
export const SENSOR_DOMAINS = ['binary_sensor', 'sensor', 'input_boolean', 'switch', 'lock'];

export const KINDS: { value: DoorKind; label: string }[] = [
  { value: 'garage', label: 'Garage door' },
  { value: 'gate', label: 'Gate' },
  { value: 'door', label: 'Door' },
  { value: 'shutter', label: 'Shutter' },
  { value: '', label: 'Other' },
];

export const MODES: { value: RelayMode; label: string; hint: string }[] = [
  { value: 'pulse', label: 'One button', hint: 'A quick press opens it, and the same press closes it. Most garage door openers work like this.' },
  { value: 'pair', label: 'Open + close', hint: 'One relay opens and another closes, each with a quick press. Common on gates.' },
  { value: 'hold', label: 'Held open', hint: 'The relay stays on while it is open and turns off to close, like a door strike.' },
];

export const DEFAULT_PULSE_MS = 500;
export const PULSE_CHOICES = [250, 500, 1000, 2000];

const BAD = ['unavailable', 'unknown', ''];
const MARKER = 'haus-marks:relay-door';

const domainOf = (id: string) => id.split('.')[0];

export function blankConfig(): RelayDoorConfig {
  return { name: '', kind: 'garage', mode: 'pulse', relay: '', pulseMs: DEFAULT_PULSE_MS, sensor: '', closedState: 'off' };
}

/**
 * The reading that means "closed" for a sensor, as a sensible starting point:
 * door / window / garage_door / opening contact sensors are "on" when open, so "off" is closed.
 * A lock reads "locked". Anything else starts at its current reading if that says closed.
 */
export function defaultClosedState(sensorId: string, currentState?: string): string {
  const d = domainOf(sensorId);
  if (d === 'lock') return 'locked';
  if (d === 'sensor') return currentState && /close/i.test(currentState) ? currentState : 'closed';
  return 'off';
}

/** The reading that means "fully open" for an open-limit sensor. */
export function defaultOpenState(sensorId: string): string {
  const d = domainOf(sensorId);
  if (d === 'lock') return 'unlocked';
  if (d === 'sensor') return 'open';
  return 'on';
}

/** What's wrong with a config, in plain words (empty = ready to save). */
export function problems(c: RelayDoorConfig): string[] {
  const out: string[] = [];
  if (!c.name.trim()) out.push('Give it a name.');
  if (!c.relay) out.push(c.mode === 'pair' ? 'Choose the relay that opens it.' : 'Choose the relay that controls it.');
  if (c.relay && !RELAY_DOMAINS.includes(domainOf(c.relay))) out.push(`${c.relay} can't be used as a relay.`);
  if (c.mode === 'pair' && !c.closeRelay) out.push('Choose the relay that closes it.');
  if (c.mode === 'pair' && c.closeRelay && c.closeRelay === c.relay) out.push('The open and close relays must be different.');
  if (c.mode === 'hold' && c.relay && !HOLD_DOMAINS.includes(domainOf(c.relay)))
    out.push('A held-open door needs a relay that stays on (a switch, light or toggle), not a button or script.');
  if (c.sensor && !c.closedState.trim()) out.push('Say what the sensor reads when it is closed.');
  if (c.openSensor && !c.sensor) out.push('Choose the closed sensor before an open-limit sensor.');
  if (c.openSensor && c.openSensor === c.sensor) out.push('The open-limit sensor must be a different sensor.');
  if (c.openSensor && !(c.openState ?? '').trim()) out.push('Say what the open-limit sensor reads when it is fully open.');
  return out;
}

/** True when the app can't know where the door is (no sensor, and the relay doesn't hold). */
export function isBlind(c: RelayDoorConfig): boolean {
  return !c.sensor && c.mode !== 'hold';
}

type Lookup = (id: string) => { state: string; last_changed?: string } | undefined;

/** Where the door is, from the sensors — the same logic as the template. */
export function doorState(c: RelayDoorConfig, get: Lookup): DoorState {
  if (!c.sensor) {
    if (c.mode !== 'hold') return 'unknown';
    const r = get(c.relay)?.state ?? '';
    if (BAD.includes(r)) return 'unknown';
    return r === 'on' ? 'open' : 'closed';
  }
  const s = get(c.sensor);
  const v = s?.state ?? '';
  if (BAD.includes(v)) return 'unknown';
  if (v === c.closedState) return 'closed';
  if (!c.openSensor) return 'open';
  const o = get(c.openSensor);
  if (!o || BAD.includes(o.state) || o.state === (c.openState ?? 'on')) return 'open';
  // between the two sensors: whichever changed last says which way it's going
  return (s?.last_changed ?? '') > (o.last_changed ?? '') ? 'opening' : 'closing';
}

/* ---------- Home Assistant template cover ---------- */

const q = (s: string) => JSON.stringify(s);

function stateRef(id: string): string {
  // states.binary_sensor.garage_contact — entity ids are [a-z0-9_] so this is safe
  const [d, ...rest] = id.split('.');
  return `states.${d}.${rest.join('.')}`;
}

/** The state template; starts with a comment holding the config so it can be edited later. */
export function stateTemplate(c: RelayDoorConfig): string | undefined {
  const marker = `{# ${MARKER} ${JSON.stringify(markerData(c))} #}`;
  const bad = '["unavailable", "unknown"]';
  if (!c.sensor) {
    if (c.mode !== 'hold') return undefined; // no sensor: Home Assistant assumes the last command worked
    return [
      marker,
      `{%- set r = states(${q(c.relay)}) -%}`,
      `{%- if r in ${bad} -%}none{%- elif r == "on" -%}open{%- else -%}closed{%- endif -%}`,
    ].join('\n');
  }
  const lines = [marker, `{%- set c = states(${q(c.sensor)}) -%}`];
  if (!c.openSensor) {
    lines.push(`{%- if c in ${bad} -%}none{%- elif c == ${q(c.closedState)} -%}closed{%- else -%}open{%- endif -%}`);
    return lines.join('\n');
  }
  lines.push(
    `{%- set o = states(${q(c.openSensor)}) -%}`,
    `{%- if c in ${bad} -%}none`,
    `{%- elif c == ${q(c.closedState)} -%}closed`,
    `{%- elif o in ${bad} or o == ${q(c.openState ?? 'on')} -%}open`,
    `{%- elif ${stateRef(c.sensor)}.last_changed > ${stateRef(c.openSensor)}.last_changed -%}opening`,
    `{%- else -%}closing{%- endif -%}`,
  );
  return lines.join('\n');
}

type Action = Record<string, unknown>;

/** A quick press of a relay. */
export function pulse(entity: string, ms: number): Action[] {
  const d = domainOf(entity);
  const target = { entity_id: entity };
  if (d === 'button' || d === 'input_button') return [{ action: `${d}.press`, target }];
  if (d === 'script') return [{ action: 'script.turn_on', target }];
  return [{ action: `${d}.turn_on`, target }, { delay: { milliseconds: ms } }, { action: `${d}.turn_off`, target }];
}

function onlyIf(template: string): Action {
  return { condition: 'template', value_template: template };
}

/** The open / close / stop actions. With one relay, a press only happens when the sensor agrees, so it can't reverse the door. */
export function actions(c: RelayDoorConfig): { open_cover: Action[]; close_cover: Action[]; stop_cover?: Action[] } {
  const ms = c.pulseMs || DEFAULT_PULSE_MS;
  if (c.mode === 'hold') {
    const d = domainOf(c.relay);
    return {
      open_cover: [{ action: `${d}.turn_on`, target: { entity_id: c.relay } }],
      close_cover: [{ action: `${d}.turn_off`, target: { entity_id: c.relay } }],
    };
  }
  if (c.mode === 'pair') {
    return {
      open_cover: pulse(c.relay, ms),
      close_cover: pulse(c.closeRelay ?? '', ms),
      ...(c.stopRelay ? { stop_cover: pulse(c.stopRelay, ms) } : {}),
    };
  }
  if (!c.sensor) return { open_cover: pulse(c.relay, ms), close_cover: pulse(c.relay, ms) };
  const s = `states(${q(c.sensor)})`;
  return {
    open_cover: [onlyIf(`{{ ${s} == ${q(c.closedState)} }}`), ...pulse(c.relay, ms)],
    close_cover: [onlyIf(`{{ ${s} not in [${q(c.closedState)}, "unavailable", "unknown"] }}`), ...pulse(c.relay, ms)],
  };
}

/** What the template cover form takes (Home Assistant's template config flow, cover step). */
export function templateOptions(c: RelayDoorConfig, opts: { forCreate: boolean; deviceId?: string }): Record<string, unknown> {
  const state = stateTemplate(c);
  // sensorless doors have no state template, so their config rides on the open action
  const out: Record<string, unknown> = { ...(state ? actions(c) : markedActions(c)) };
  if (state) out.state = state;
  if (opts.forCreate) {
    out.name = c.name.trim();
    if (c.kind) out.device_class = c.kind;
  }
  if (opts.deviceId) out.device_id = opts.deviceId;
  return out;
}

function markerData(c: RelayDoorConfig) {
  const d: Record<string, unknown> = { v: 1, kind: c.kind, mode: c.mode, relay: c.relay, pulseMs: c.pulseMs };
  if (c.mode === 'pair') {
    d.closeRelay = c.closeRelay;
    if (c.stopRelay) d.stopRelay = c.stopRelay;
  }
  if (c.sensor) {
    d.sensor = c.sensor;
    d.closedState = c.closedState;
    if (c.openSensor) {
      d.openSensor = c.openSensor;
      d.openState = c.openState;
    }
  }
  return d;
}

/**
 * Read a config back out of a state template. Returns null for template covers Haus Marks didn't
 * make. Doors without a sensor have no state template; pass their actions to `fromActions`.
 */
export function parseStateTemplate(template: unknown, name: string): RelayDoorConfig | null {
  if (typeof template !== 'string') return null;
  const m = template.match(/\{#\s*haus-marks:relay-door\s+(\{.*?\})\s*#\}/s);
  if (!m) return null;
  try {
    const d = JSON.parse(m[1]) as Partial<RelayDoorConfig> & { v?: number };
    if (!d.relay || !d.mode) return null;
    return {
      ...blankConfig(),
      name,
      kind: (d.kind ?? '') as DoorKind,
      mode: d.mode,
      relay: d.relay,
      closeRelay: d.closeRelay,
      stopRelay: d.stopRelay,
      pulseMs: Number(d.pulseMs) || DEFAULT_PULSE_MS,
      sensor: d.sensor ?? '',
      closedState: d.closedState ?? 'off',
      openSensor: d.openSensor,
      openState: d.openState,
    };
  } catch {
    return null;
  }
}

/** A sensorless door made here keeps its config in a marker variable on the open action. */
export const MARKER_VARIABLE = 'haus_marks_relay_door';

/** Actions with the config attached (so sensorless doors can be edited later too). */
export function markedActions(c: RelayDoorConfig) {
  const a = actions(c);
  return { ...a, open_cover: [{ variables: { [MARKER_VARIABLE]: JSON.stringify(markerData(c)) } }, ...a.open_cover] };
}

/** Read a config from a template cover's saved options (state template first, then the open action). */
export function parseOptions(options: { state?: unknown; open_cover?: unknown }, name: string): RelayDoorConfig | null {
  return parseStateTemplate(options.state, name) ?? parseActions(options.open_cover, name);
}

export function parseActions(openCover: unknown, name: string): RelayDoorConfig | null {
  if (!Array.isArray(openCover)) return null;
  const first = openCover[0] as { variables?: Record<string, unknown> } | undefined;
  const raw = first?.variables?.[MARKER_VARIABLE];
  if (typeof raw !== 'string') return null;
  return parseStateTemplate(`{# ${MARKER} ${raw} #}`, name);
}

/** Every entity a door depends on (to show which are offline). */
export function partsOf(c: RelayDoorConfig): { id: string; role: string }[] {
  const out = [{ id: c.relay, role: c.mode === 'pair' ? 'Open relay' : 'Relay' }];
  if (c.mode === 'pair' && c.closeRelay) out.push({ id: c.closeRelay, role: 'Close relay' });
  if (c.mode === 'pair' && c.stopRelay) out.push({ id: c.stopRelay, role: 'Stop relay' });
  if (c.sensor) out.push({ id: c.sensor, role: c.openSensor ? 'Closed sensor' : 'Sensor' });
  if (c.openSensor) out.push({ id: c.openSensor, role: 'Open sensor' });
  return out.filter((p) => p.id);
}
