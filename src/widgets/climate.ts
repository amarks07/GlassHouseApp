import type { HassEntity } from 'home-assistant-js-websocket';

import type { ModeOption } from '@/components/ModeButtons';
import type { IconName } from '@/components/Icon';
import { colors } from '@/theme';

const HVAC: Record<string, { label: string; icon: IconName; color: string }> = {
  off: { label: 'Off', icon: 'power', color: '#636366' },
  heat: { label: 'Heat', icon: 'thermo', color: '#c2410c' },
  cool: { label: 'Cool', icon: 'snow', color: colors.blueStrong },
  heat_cool: { label: 'Auto', icon: 'refresh', color: '#7c4dcc' },
  auto: { label: 'Auto', icon: 'refresh', color: '#7c4dcc' },
  fan_only: { label: 'Fan', icon: 'fan', color: '#0f766e' },
  dry: { label: 'Dry', icon: 'cloud', color: '#8a6a3f' },
};

const FAN: Record<string, { label: string; icon: IconName }> = {
  auto: { label: 'Auto', icon: 'refresh' },
  on: { label: 'On', icon: 'fan' },
  off: { label: 'Off', icon: 'power' },
  low: { label: 'Low', icon: 'fan' },
  medium: { label: 'Medium', icon: 'fan' },
  high: { label: 'High', icon: 'fan' },
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');

export const hvacModes = (e?: HassEntity) => (e?.attributes.hvac_modes as string[] | undefined) ?? [];
export const fanModes = (e?: HassEntity) => (e?.attributes.fan_modes as string[] | undefined) ?? [];
export const presetModes = (e?: HassEntity) => (e?.attributes.preset_modes as string[] | undefined) ?? [];

/**
 * Heating / cooling modes only. "Fan only" isn't one of them — the fan has its own control —
 * and schedules can't use Auto (heat & cool), since a schedule sets one temperature.
 */
export function hvacOptions(modes: string[], opts: { schedule?: boolean; hidden?: string[] } = {}): ModeOption<string>[] {
  return modes
    .filter((m) => m !== 'fan_only' && !(opts.hidden ?? []).includes(m) && !(opts.schedule && (m === 'heat_cool' || m === 'auto')))
    .map((m) => ({ value: m, label: HVAC[m]?.label ?? cap(m), icon: HVAC[m]?.icon ?? 'thermo', color: HVAC[m]?.color }));
}
export function fanOptions(modes: string[], hidden: string[] = []): ModeOption<string>[] {
  return modes
    .filter((m) => !hidden.includes(m))
    .map((m) => ({ value: m, label: FAN[m]?.label ?? cap(m), icon: FAN[m]?.icon ?? 'fan' }));
}
export const presetLabel = (p: string) => (p === 'none' ? 'None' : cap(p));
export const hvacColor = (mode: string) => HVAC[mode]?.color ?? colors.heat;

/** heat_cool / auto thermostats hold a range instead of one setpoint */
export function isRange(e?: HassEntity) {
  return e?.attributes.target_temp_low !== undefined && e?.attributes.target_temp_high !== undefined && (e.state === 'heat_cool' || e.state === 'auto');
}

export function climateStatus(e?: HassEntity): string {
  if (!e) return '';
  const action = (e.attributes.hvac_action as string | undefined) ?? e.state;
  const cur = e.attributes.current_temperature as number | undefined;
  const hum = e.attributes.current_humidity as number | undefined;
  return [cap(action), cur !== undefined ? `now ${cur}°` : '', hum !== undefined ? `${hum}%` : ''].filter(Boolean).join(' · ');
}

/** what a thermostat tile shows until you choose */
export const DEFAULT_CLIMATE_CONTROLS: ('mode' | 'fan' | 'preset')[] = ['mode', 'fan'];

export const hvacLabel = (mode: string) => HVAC[mode]?.label ?? cap(mode);

/** per-thermostat choices made in Settings → Thermostats: which options it offers */
export interface ClimatePrefs {
  hiddenModes: string[];
  hiddenFans: string[];
  presets: boolean;
}
export const DEFAULT_CLIMATE_PREFS: ClimatePrefs = { hiddenModes: [], hiddenFans: [], presets: true };
