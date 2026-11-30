import type { HassEntity } from 'home-assistant-js-websocket';

export const domainOf = (id: string) => id.split('.')[0];

export const nameOf = (e: HassEntity | undefined, fallback = '') =>
  (e?.attributes.friendly_name as string | undefined) ?? fallback ?? e?.entity_id ?? '';

export const isOn = (e: HassEntity | undefined) => e?.state === 'on';

export function brightnessPct(e: HassEntity | undefined): number {
  if (!e || e.state !== 'on') return 0;
  const b = e.attributes.brightness;
  return typeof b === 'number' ? Math.round((b / 255) * 100) : 100;
}

export function supportsColor(e: HassEntity | undefined): boolean {
  const modes = (e?.attributes.supported_color_modes as string[] | undefined) ?? [];
  return modes.some((m) => ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'].includes(m));
}

export function supportsTemp(e: HassEntity | undefined): boolean {
  const modes = (e?.attributes.supported_color_modes as string[] | undefined) ?? [];
  return modes.includes('color_temp');
}

export function supportsBrightness(e: HassEntity | undefined): boolean {
  const modes = (e?.attributes.supported_color_modes as string[] | undefined) ?? [];
  return modes.length > 0 && !modes.every((m) => m === 'onoff');
}

const toHex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

export function hsToHex(h: number, s: number, v = 100): string {
  const sat = s / 100;
  const val = v / 100;
  const c = val * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = val - c;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

/** Approximate color of white light at a given temperature. */
export function kelvinToHex(kelvin: number): string {
  const t = kelvin / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return toHex(r, g, b);
}

/** The color a light is currently emitting (for dots, sliders, glows). */
export function lightColor(e: HassEntity | undefined): string {
  if (!e || e.state !== 'on') return '#8e8e93';
  const a = e.attributes;
  if (a.color_mode === 'color_temp' && typeof a.color_temp_kelvin === 'number') {
    // warm the displayed color a bit so 2700K reads as "warm"
    return a.color_temp_kelvin < 3500 ? '#ffcf7a' : kelvinToHex(a.color_temp_kelvin as number);
  }
  if (Array.isArray(a.hs_color)) return hsToHex(a.hs_color[0], Math.max(35, a.hs_color[1]));
  if (Array.isArray(a.rgb_color)) return toHex(a.rgb_color[0], a.rgb_color[1], a.rgb_color[2]);
  return '#ffcf7a';
}

export function lightSummary(e: HassEntity | undefined): string {
  if (!e) return 'Unavailable';
  if (e.state === 'unavailable') return 'Unavailable';
  if (e.state !== 'on') return 'Off';
  const pct = brightnessPct(e);
  const a = e.attributes;
  if (a.color_mode === 'color_temp' && typeof a.color_temp_kelvin === 'number') return `${pct}% · ${a.color_temp_kelvin}K`;
  if (a.color_mode === 'hs' && Array.isArray(a.hs_color)) return `${pct}% · ${hueName(a.hs_color[0])}`;
  return `${pct}%`;
}

export function hueName(h: number): string {
  if (h < 15 || h >= 345) return 'Red';
  if (h < 45) return 'Orange';
  if (h < 70) return 'Yellow';
  if (h < 160) return 'Green';
  if (h < 200) return 'Cyan';
  if (h < 255) return 'Blue';
  if (h < 300) return 'Purple';
  return 'Pink';
}

export function relativeTime(iso: string | undefined): string {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function weatherLabel(state: string): string {
  const map: Record<string, string> = {
    'clear-night': 'Clear',
    cloudy: 'Cloudy',
    exceptional: 'Exceptional',
    fog: 'Fog',
    hail: 'Hail',
    lightning: 'Lightning',
    'lightning-rainy': 'Storms',
    partlycloudy: 'Partly Cloudy',
    pouring: 'Pouring',
    rainy: 'Rain',
    snowy: 'Snow',
    'snowy-rainy': 'Sleet',
    sunny: 'Sunny',
    windy: 'Windy',
    'windy-variant': 'Windy',
  };
  return map[state] ?? state;
}
