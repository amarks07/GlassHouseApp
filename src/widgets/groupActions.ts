// Pure logic for widget-group buttons (no React Native imports; unit-tested in tests/).

export interface ButtonLike {
  action: 'entity' | 'service' | 'panel';
  entityId?: string;
  service?: string;
  data?: string;
}

export interface ServiceCall {
  domain: string;
  service: string;
  data: Record<string, unknown>;
}

const domainOf = (id: string) => id.split('.')[0];

/** Domains a group button can drive directly. */
export const BUTTON_DOMAINS = [
  'light',
  'switch',
  'fan',
  'scene',
  'script',
  'automation',
  'input_boolean',
  'button',
  'input_button',
  'lock',
  'cover',
  'media_player',
  'climate',
  'humidifier',
  'vacuum',
];

const ON_STATES = new Set(['on', 'open', 'opening', 'unlocked', 'playing', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only', 'cleaning']);

/** Whether the button should look "lit". Momentary things (scenes, scripts, buttons) never stay lit. */
export function buttonIsOn(entityId: string | undefined, state: string | undefined): boolean {
  if (!entityId || !state) return false;
  const d = domainOf(entityId);
  if (d === 'scene' || d === 'button' || d === 'input_button') return false;
  if (d === 'script') return state === 'on'; // running
  return ON_STATES.has(state);
}

/**
 * Doors and locks: opening / unlocking from a dashboard button needs a press-and-hold,
 * the same as the lock and garage tiles. Closing and locking is a normal tap.
 */
export function needsHold(b: ButtonLike, state: string | undefined): boolean {
  if (b.action !== 'entity' || !b.entityId) return false;
  const d = domainOf(b.entityId);
  if (d === 'lock') return state !== 'unlocked';
  if (d === 'cover') return state === 'closed' || state === 'closing';
  return false;
}

/** Parse the optional JSON service data. Returns an error message for bad JSON. */
export function parseServiceData(text: string | undefined): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } {
  if (!text || !text.trim()) return { ok: true, data: {} };
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: 'Service data must be a JSON object, like {"brightness_pct": 50}' };
    return { ok: true, data: v as Record<string, unknown> };
  } catch {
    return { ok: false, error: 'Service data is not valid JSON' };
  }
}

/** The Home Assistant service a tap should call, or null when there's nothing to call. */
export function buttonCommand(b: ButtonLike, state: string | undefined): ServiceCall | null {
  if (b.action === 'panel') return null;
  if (b.action === 'service') {
    const [domain, service] = (b.service ?? '').trim().split('.');
    if (!domain || !service) return null;
    const parsed = parseServiceData(b.data);
    if (!parsed.ok) return null;
    const data = { ...parsed.data };
    if (b.entityId && data.entity_id === undefined) data.entity_id = b.entityId;
    return { domain, service, data };
  }
  const id = b.entityId;
  if (!id) return null;
  const d = domainOf(id);
  const target = { entity_id: id };
  switch (d) {
    case 'scene':
    case 'script':
      return { domain: d, service: 'turn_on', data: target };
    case 'button':
    case 'input_button':
      return { domain: d, service: 'press', data: target };
    case 'lock':
      return { domain: 'lock', service: state === 'unlocked' ? 'lock' : 'unlock', data: target };
    case 'cover':
      return { domain: 'cover', service: state === 'closed' || state === 'closing' ? 'open_cover' : 'close_cover', data: target };
    case 'media_player':
      return { domain: d, service: 'media_play_pause', data: target };
    case 'vacuum':
      return { domain: d, service: state === 'cleaning' ? 'return_to_base' : 'start', data: target };
    case 'climate':
    case 'humidifier':
    case 'light':
    case 'switch':
    case 'fan':
    case 'automation':
    case 'input_boolean':
      return { domain: d, service: 'toggle', data: target };
    default:
      return { domain: 'homeassistant', service: 'toggle', data: target };
  }
}

const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

/** WCAG relative luminance of a #rgb / #rrggbb colour (0 = black, 1 = white). */
export function luminance(hex: string): number {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return 0;
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** White or near-black text, whichever reads better on a custom button colour (WCAG contrast). */
export function textOn(hex: string): string {
  const l = luminance(hex);
  const onWhite = 1.05 / (l + 0.05);
  const onDark = (l + 0.05) / (luminance('#1c1c1e') + 0.05);
  return onWhite >= onDark ? '#fff' : '#1c1c1e';
}
