import type { HassEntity } from 'home-assistant-js-websocket';
import { View } from 'react-native';

import { Chip, IconButton, T } from '@/components/controls';
import { ModeButtons } from '@/components/ModeButtons';
import { useEntity, useHass } from '@/ha/HomeAssistantProvider';
import { useSettings } from '@/state/settings';
import { DEFAULT_CLIMATE_PREFS, fanModes, fanOptions, hvacModes, hvacOptions, isRange, presetLabel, presetModes, type ClimatePrefs } from '@/widgets/climate';

/** − 68° + : one setpoint with big steppers */
export function Setpoint({ label, value, onChange, step, min, max, big }: { label: string; value: number; onChange: (v: number) => void; step: number; min: number; max: number; big?: boolean }) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v * 10) / 10));
  return (
    <View style={{ alignItems: 'center', gap: 4, flex: 1 }}>
      <T v="section">{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: big ? 18 : 10 }}>
        <IconButton icon="minus" size={big ? 56 : 44} onPress={() => onChange(clamp(value - step))} accessibilityLabel={`Lower ${label.toLowerCase()}`} />
        <T style={{ fontSize: big ? 64 : 40, fontWeight: '200', minWidth: big ? 110 : 72, textAlign: 'center' }} accessibilityLiveRegion="polite" accessibilityLabel={`${label} ${value} degrees`}>
          {value}°
        </T>
        <IconButton icon="plus" size={big ? 56 : 44} onPress={() => onChange(clamp(value + step))} accessibilityLabel={`Raise ${label.toLowerCase()}`} />
      </View>
    </View>
  );
}

export function climateLimits(e?: HassEntity) {
  return {
    step: (e?.attributes.target_temp_step as number | undefined) ?? 1,
    min: (e?.attributes.min_temp as number | undefined) ?? 45,
    max: (e?.attributes.max_temp as number | undefined) ?? 95,
  };
}

/** Which options this thermostat offers in the app (Settings → Thermostats). */
export function useClimatePrefs(entityId: string | undefined) {
  const { settings, update } = useSettings();
  const prefs: ClimatePrefs = { ...DEFAULT_CLIMATE_PREFS, ...(entityId ? settings.climatePrefs[entityId] : undefined) };
  const set = (patch: Partial<ClimatePrefs>) => entityId && update({ climatePrefs: { ...settings.climatePrefs, [entityId]: { ...prefs, ...patch } } });
  return { prefs, set };
}

/**
 * Setpoint(s), heat / cool mode, fan and preset for one thermostat, honouring the options
 * chosen in Settings. Mode and fan are separate rows: they're independent settings.
 */
export function ClimateControls({ entityId, big }: { entityId: string; big?: boolean }) {
  const e = useEntity(entityId);
  const { callService } = useHass();
  const { prefs } = useClimatePrefs(entityId);
  const lim = climateLimits(e);
  const svc = (service: string, data: Record<string, unknown>) => callService('climate', service, { entity_id: entityId, ...data });
  const range = isRange(e);
  const target = Number(e?.attributes.temperature ?? 70);
  const low = Number(e?.attributes.target_temp_low ?? 66);
  const high = Number(e?.attributes.target_temp_high ?? 74);
  const modes = hvacOptions(hvacModes(e), { hidden: prefs.hiddenModes });
  const fans = fanOptions(fanModes(e), prefs.hiddenFans);
  const presets = prefs.presets ? presetModes(e) : [];

  return (
    <View style={{ gap: 20 }}>
      {e?.state !== 'off' && e?.state !== 'fan_only' && (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {range ? (
            <>
              <Setpoint label="Heat to" value={low} {...lim} onChange={(v) => svc('set_temperature', { target_temp_low: Math.min(v, high - lim.step), target_temp_high: high })} />
              <Setpoint label="Cool to" value={high} {...lim} onChange={(v) => svc('set_temperature', { target_temp_low: low, target_temp_high: Math.max(v, low + lim.step) })} />
            </>
          ) : (
            <Setpoint big={big} label="Set to" value={target} {...lim} onChange={(v) => svc('set_temperature', { temperature: v })} />
          )}
        </View>
      )}
      {modes.length > 0 && (
        <View style={{ gap: 8 }}>
          <T v="section">Heating & cooling</T>
          <ModeButtons label="Heating and cooling mode" value={e?.state} options={modes} onChange={(m) => svc('set_hvac_mode', { hvac_mode: m })} />
        </View>
      )}
      {fans.length > 0 && (
        <View style={{ gap: 8 }}>
          <T v="section">Fan</T>
          <ModeButtons label="Fan mode" value={e?.attributes.fan_mode as string | undefined} options={fans} onChange={(m) => svc('set_fan_mode', { fan_mode: m })} />
        </View>
      )}
      {presets.length > 0 && (
        <View style={{ gap: 8 }}>
          <T v="section">Preset</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {presets.map((pr) => (
              <Chip key={pr} label={presetLabel(pr)} active={e?.attributes.preset_mode === pr} onPress={() => svc('set_preset_mode', { preset_mode: pr })} />
            ))}
          </View>
        </View>
      )}
    </View>
  );
}
