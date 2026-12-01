import type { HassEntity } from 'home-assistant-js-websocket';
import { Pressable, View } from 'react-native';

import { dailyPlan, dayProfile, describeAction, formatTime, type Schedule } from '@/automation/schedules';
import { newScheduleId } from '@/automation/useSchedules';
import { useState } from 'react';
import { Bubble, Chip, IconButton, T, Toggle } from '@/components/controls';
import { ModeButtons } from '@/components/ModeButtons';
import { ScheduleList } from '@/components/ScheduleList';
import { Row } from '@/components/SettingsKit';
import { nameOf } from '@/ha/format';
import { useEntity, useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useDashboards, type WidgetConfig } from '@/state/dashboards';
import { usePalette } from '@/state/theme';
import { climateStatus, DEFAULT_CLIMATE_CONTROLS, fanModes, fanOptions, hvacColor, hvacModes, hvacOptions, isRange, presetLabel, presetModes } from '@/widgets/climate';

type Controls = NonNullable<WidgetConfig['climateControls']>;

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function segTemp(s: Schedule | null): string {
  const c = s?.climate;
  if (!c) return '';
  if (c.hvacMode === 'off') return 'Off';
  if (c.low !== undefined && c.high !== undefined) return `${c.low}–${c.high}°`;
  return c.temperature !== undefined ? `${c.temperature}°` : '';
}

/** One day's temperatures as a bar: each period is as wide as it lasts, warmer = more orange. */
function DayTimeline({ schedules }: { schedules: Schedule[] }) {
  const p = usePalette();
  const [day, setDay] = useState(() => new Date().getDay());
  const segs = dayProfile(schedules, day);
  const temps = schedules.map((s) => s.climate?.temperature ?? s.climate?.low).filter((t): t is number => t !== undefined);
  const lo = Math.min(...temps, 60);
  const hi = Math.max(...temps, 76);
  const color = (s: Schedule | null) => {
    const t = s?.climate?.temperature ?? s?.climate?.low;
    if (!s || t === undefined || s.climate?.hvacMode === 'off') return p.track;
    const k = (t - lo) / Math.max(1, hi - lo);
    // cool blue → warm orange
    const r = Math.round(40 + k * 190);
    const g = Math.round(110 + (1 - Math.abs(k - 0.5) * 2) * 40);
    const b = Math.round(220 - k * 170);
    return `rgb(${r},${g},${b})`;
  };
  if (schedules.length === 0) return null;
  return (
    <View style={{ gap: 8, marginBottom: 6 }}>
      <View style={{ flexDirection: 'row', gap: 4 }} accessibilityRole="tablist" accessibilityLabel="Day to show">
        {DAY_LETTERS.map((l, i) => (
          <Pressable
            key={i}
            onPress={() => setDay(i)}
            accessibilityRole="tab"
            accessibilityLabel={DAY_NAMES[i]}
            accessibilityState={{ selected: day === i }}
            style={{ flex: 1, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: day === i ? p.selected : 'transparent' }}>
            <T v="label" style={{ color: day === i ? p.onSelected : p.text }}>{l}</T>
          </Pressable>
        ))}
      </View>
      <View
        style={{ flexDirection: 'row', height: 46, borderRadius: 14, overflow: 'hidden', backgroundColor: p.track }}
        accessible
        accessibilityLabel={`${DAY_NAMES[day]}: ${segs
          .map((x) => `from ${formatTime(`${Math.floor(x.start / 60)}:${x.start % 60}`)} ${x.schedule ? segTemp(x.schedule) : 'no change'}`)
          .join(', ')}`}>
        {segs.map((x) => (
          <View
            key={x.start}
            style={{ flex: x.end - x.start, backgroundColor: color(x.schedule), alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderRightColor: 'rgba(0,0,0,0.25)' }}>
            {x.end - x.start >= 90 && (
              <T v="label" media numberOfLines={1} style={{ fontSize: 12, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 3 }}>
                {segTemp(x.schedule)}
              </T>
            )}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {['12a', '6a', '12p', '6p', '12a'].map((h, i) => (
          <T key={i} v="caption" style={{ fontSize: 11 }}>{h}</T>
        ))}
      </View>
    </View>
  );
}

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

function limits(e?: HassEntity) {
  return {
    step: (e?.attributes.target_temp_step as number | undefined) ?? 1,
    min: (e?.attributes.min_temp as number | undefined) ?? 45,
    max: (e?.attributes.max_temp as number | undefined) ?? 95,
  };
}

/**
 * Everything for one thermostat: setpoint(s), heat/cool mode, fan, preset, which of those the
 * home-screen tile shows, and schedules (saved to Home Assistant as automations).
 */
export function ThermostatSheet({ entityId, widgetId, onClose }: { entityId: string; widgetId?: string; onClose: () => void }) {
  const e = useEntity(entityId);
  const p = usePalette();
  const { callService } = useHass();
  const pending = useIsPending(entityId);
  const { isPhone } = useLayoutMetrics();
  const { active, updateWidget } = useDashboards();
  const widget = widgetId ? active.widgets[widgetId] : undefined;
  const controls = widget?.climateControls ?? DEFAULT_CLIMATE_CONTROLS;
  const lim = limits(e);
  const unit = '°';
  const svc = (service: string, data: Record<string, unknown>) => callService('climate', service, { entity_id: entityId, ...data });
  const range = isRange(e);
  const target = Number(e?.attributes.temperature ?? 70);
  const low = Number(e?.attributes.target_temp_low ?? 66);
  const high = Number(e?.attributes.target_temp_high ?? 74);
  const fans = fanModes(e);
  const presets = presetModes(e);

  const now = (
    <View style={{ gap: 20 }}>
      {e?.state !== 'off' && e?.state !== 'fan_only' && (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {range ? (
            <>
              <Setpoint label="Heat to" value={low} {...lim} onChange={(v) => svc('set_temperature', { target_temp_low: Math.min(v, high - lim.step), target_temp_high: high })} />
              <Setpoint label="Cool to" value={high} {...lim} onChange={(v) => svc('set_temperature', { target_temp_low: low, target_temp_high: Math.max(v, low + lim.step) })} />
            </>
          ) : (
            <Setpoint big label="Set to" value={target} {...lim} onChange={(v) => svc('set_temperature', { temperature: v })} />
          )}
        </View>
      )}
      {hvacModes(e).length > 0 && (
        <View style={{ gap: 8 }}>
          <T v="section">Mode</T>
          <ModeButtons label="Heating and cooling mode" value={e?.state} options={hvacOptions(hvacModes(e))} onChange={(m) => svc('set_hvac_mode', { hvac_mode: m })} />
        </View>
      )}
      {fans.length > 0 && (
        <View style={{ gap: 8 }}>
          <T v="section">Fan</T>
          <ModeButtons label="Fan mode" value={e?.attributes.fan_mode as string | undefined} options={fanOptions(fans)} onChange={(m) => svc('set_fan_mode', { fan_mode: m })} />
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

  const toggleControl = (c: Controls[number], on: boolean) =>
    widgetId && updateWidget(widgetId, { climateControls: on ? [...controls.filter((x) => x !== c), c] : controls.filter((x) => x !== c) });

  const side = (
    <View style={{ gap: 20 }}>
      <View style={{ gap: 10 }}>
        <T v="heading">Schedule</T>
        <T v="caption">Set different temperatures through the day — each time below changes the thermostat until the next one.</T>
        <ScheduleList
          header={(list) => <DayTimeline schedules={list} />}
          plans={
            hvacModes(e).some((m) => m === 'heat' || m === 'cool')
              ? [
                  {
                    label: 'Add a weekday plan (wake, away, home, sleep)',
                    icon: 'sparkles',
                    make: () =>
                      dailyPlan({
                        entityId,
                        mode: e?.state === 'cool' ? 'cool' : 'heat',
                        comfort: range ? (e?.state === 'cool' ? high : low) : target,
                        days: [1, 2, 3, 4, 5],
                        idFor: () => newScheduleId(),
                      }),
                  },
                ]
              : undefined
          }
          kind="climate"
          entityId={entityId}
          unit={unit}
          defaults={{ time: '06:30', climate: range ? { hvacMode: e?.state, low, high } : { hvacMode: e?.state === 'off' ? hvacModes(e).find((m) => m !== 'off') : e?.state, temperature: target } }}
          renderAction={(d, set) => {
            const c = d.climate ?? {};
            const setC = (patch: typeof c) => set({ climate: { ...c, ...patch } });
            const ranged = (c.hvacMode === 'heat_cool' || c.hvacMode === 'auto') && e?.attributes.target_temp_low !== undefined;
            return (
              <View style={{ gap: 14 }}>
                <T v="section">Then set</T>
                <ModeButtons
                  compact
                  label="Scheduled mode"
                  value={c.hvacMode}
                  options={hvacOptions(hvacModes(e))}
                  onChange={(m) => {
                    const r = (m === 'heat_cool' || m === 'auto') && e?.attributes.target_temp_low !== undefined;
                    setC(r ? { hvacMode: m, low: c.low ?? low, high: c.high ?? high, temperature: undefined } : { hvacMode: m, temperature: c.temperature ?? target, low: undefined, high: undefined });
                  }}
                />
                {c.hvacMode !== 'off' && c.hvacMode !== 'fan_only' && (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {ranged ? (
                      <>
                        <Setpoint label="Heat to" value={c.low ?? low} {...lim} onChange={(v) => setC({ low: Math.min(v, (c.high ?? high) - lim.step) })} />
                        <Setpoint label="Cool to" value={c.high ?? high} {...lim} onChange={(v) => setC({ high: Math.max(v, (c.low ?? low) + lim.step) })} />
                      </>
                    ) : (
                      <Setpoint label="Temperature" value={c.temperature ?? target} {...lim} onChange={(v) => setC({ temperature: v })} />
                    )}
                  </View>
                )}
                {fans.length > 0 && c.hvacMode !== 'off' && (
                  <ModeButtons compact label="Scheduled fan mode" value={c.fanMode} options={fanOptions(fans)} onChange={(m) => setC({ fanMode: c.fanMode === m ? undefined : m })} />
                )}
                <T v="caption">{describeAction(d, unit) || 'Pick what should change.'}</T>
              </View>
            );
          }}
        />
      </View>
      {widgetId && (
        <View>
          <T v="heading">On the home screen tile</T>
          <T v="caption" style={{ marginTop: 2 }}>Choose which controls show on this tile. Bigger tiles fit more.</T>
          <Row first title="Heat / cool mode" right={<Toggle value={controls.includes('mode')} onChange={(v) => toggleControl('mode', v)} />} />
          {fans.length > 0 && <Row title="Fan" right={<Toggle value={controls.includes('fan')} onChange={(v) => toggleControl('fan', v)} />} />}
          {presets.length > 0 && <Row title="Preset" right={<Toggle value={controls.includes('preset')} onChange={(v) => toggleControl('preset', v)} />} />}
        </View>
      )}
    </View>
  );

  return (
    <View style={{ gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Bubble size={48} icon="thermo" color={hvacColor(e?.state ?? 'heat')} loading={pending} />
        <View style={{ flex: 1 }}>
          <T v="title" numberOfLines={1}>{nameOf(e, entityId)}</T>
          <T v="caption" numberOfLines={1}>{climateStatus(e)}</T>
        </View>
        <IconButton icon="x" size={44} onPress={onClose} accessibilityLabel="Close" />
      </View>
      {isPhone ? (
        <>
          {now}
          <View style={{ height: 1, backgroundColor: p.divider }} />
          {side}
        </>
      ) : (
        <View style={{ flexDirection: 'row', gap: 28, alignItems: 'flex-start' }}>
          <View style={{ flex: 1.1 }}>{now}</View>
          <View style={{ flex: 1 }}>{side}</View>
        </View>
      )}
    </View>
  );
}
