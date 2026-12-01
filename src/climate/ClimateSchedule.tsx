import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { dailyPlan, dayProfile, describeAction, formatTime, nextRun, type Schedule } from '@/automation/schedules';
import { newScheduleId, useSchedules } from '@/automation/useSchedules';
import { T } from '@/components/controls';
import { ModeButtons } from '@/components/ModeButtons';
import { ScheduleList } from '@/components/ScheduleList';
import { useEntity } from '@/ha/HomeAssistantProvider';
import { usePalette } from '@/state/theme';
import { fanModes, fanOptions, hvacModes, hvacOptions } from '@/widgets/climate';
import { climateLimits, Setpoint, useClimatePrefs } from './ClimateControls';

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
export function DayTimeline({ schedules }: { schedules: Schedule[] }) {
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


/** "Next: 5:30 PM Return · Heat 68°" for the thermostat popup */
export function useNextClimateChange(entityId: string) {
  const { list } = useSchedules('climate', entityId);
  const [now] = useState(() => new Date());
  const next = list
    .map((s) => ({ s, at: nextRun(s, now) }))
    .filter((x): x is { s: Schedule; at: Date } => !!x.at)
    .sort((a, b) => a.at.getTime() - b.at.getTime())[0];
  if (!next) return null;
  const day = next.at.toDateString() === now.toDateString() ? '' : `${next.at.toLocaleDateString([], { weekday: 'short' })} `;
  return `${day}${formatTime(next.s.time)}${next.s.name ? ` ${next.s.name}` : ''} · ${describeAction(next.s)}`;
}

/**
 * The temperature schedule for one thermostat: a day timeline, a one-tap weekday plan and the
 * list of changes. Schedules set Off / Heat / Cool with one temperature — not Auto.
 */
export function ClimateSchedule({ entityId }: { entityId: string }) {
  const e = useEntity(entityId);
  const { prefs } = useClimatePrefs(entityId);
  const lim = climateLimits(e);
  const target = Number(e?.attributes.temperature ?? 70);
  const modes = hvacOptions(hvacModes(e), { schedule: true, hidden: prefs.hiddenModes });
  const fans = fanOptions(fanModes(e), prefs.hiddenFans);
  const heatOrCool = modes.some((m) => m.value === 'heat' || m.value === 'cool');
  const defaultMode = e?.state === 'cool' ? 'cool' : modes.find((m) => m.value === 'heat')?.value ?? modes[0]?.value;

  return (
    <ScheduleList
      kind="climate"
      entityId={entityId}
      unit="°"
      header={(list) => <DayTimeline schedules={list} />}
      plans={
        heatOrCool
          ? [
              {
                label: 'Add a weekday plan (wake, away, home, sleep)',
                icon: 'sparkles',
                make: () => dailyPlan({ entityId, mode: defaultMode === 'cool' ? 'cool' : 'heat', comfort: target, days: [1, 2, 3, 4, 5], idFor: () => newScheduleId() }),
              },
            ]
          : undefined
      }
      defaults={{ time: '06:30', climate: { hvacMode: defaultMode, temperature: target } }}
      renderAction={(d, set) => {
        const c = d.climate ?? {};
        const setC = (patch: typeof c) => set({ climate: { ...c, ...patch, low: undefined, high: undefined } });
        return (
          <View style={{ gap: 14 }}>
            <T v="section">Then set</T>
            <ModeButtons compact label="Scheduled heating and cooling mode" value={c.hvacMode} options={modes} onChange={(m) => setC({ hvacMode: m, temperature: c.temperature ?? target })} />
            {c.hvacMode !== 'off' && <Setpoint label="Temperature" value={c.temperature ?? target} {...lim} onChange={(v) => setC({ temperature: v })} />}
            {fans.length > 0 && (
              <View style={{ gap: 6 }}>
                <T v="section">Fan (optional)</T>
                <ModeButtons compact label="Scheduled fan mode" value={c.fanMode} options={fans} onChange={(m) => setC({ fanMode: c.fanMode === m ? undefined : m })} />
              </View>
            )}
            <T v="caption">{describeAction(d) || 'Pick what should change.'}</T>
          </View>
        );
      }}
    />
  );
}
