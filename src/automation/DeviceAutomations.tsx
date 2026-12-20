import { useState } from 'react';
import { View } from 'react-native';

import { Chip, IconButton, Segmented, T } from '@/components/controls';
import { ScheduleList } from '@/components/ScheduleList';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { describeAction, formatTime, nextRun, type Schedule } from './schedules';
import { useSchedules } from './useSchedules';

const BRIGHTNESS = [10, 25, 50, 75, 100];

/** "Today 7:00 PM · Turn on" — the next scheduled change for a device, or null. */
export function useNextPowerChange(key: string) {
  const { list } = useSchedules('power', key);
  const [now] = useState(() => new Date());
  const next = list
    .map((s) => ({ s, at: nextRun(s, now) }))
    .filter((x): x is { s: Schedule; at: Date } => !!x.at)
    .sort((a, b) => a.at.getTime() - b.at.getTime())[0];
  return {
    count: list.length,
    next: next ? `${next.at.toDateString() === now.toDateString() ? 'Today' : next.at.toLocaleDateString([], { weekday: 'short' })} ${formatTime(next.s.time)} · ${describeAction(next.s)}` : null,
  };
}

/**
 * The automations button on a device menu: a calendar-clock icon, with a badge when the
 * device already has schedules.
 */
export function AutomationsButton({ scheduleKey, device, onPress, size = 44 }: { scheduleKey: string; device: string; onPress: () => void; size?: number }) {
  const { count } = useNextPowerChange(scheduleKey);
  return (
    <View>
      <IconButton
        icon="schedule"
        size={size}
        onPress={onPress}
        accessibilityLabel={`Automations for ${device}${count ? `, ${count} ${count === 1 ? 'schedule' : 'schedules'}` : ''}`}
        accessibilityHint="Turn it on or off on a schedule"
      />
      {count > 0 && (
        <View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={{ position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.blueStrong, alignItems: 'center', justifyContent: 'center' }}>
          <T v="label" style={{ color: '#fff', fontSize: 11, lineHeight: 14 }}>{count}</T>
        </View>
      )}
    </View>
  );
}

/**
 * On / off schedules for one device (or a room's lights): shown inside the device menu in
 * place of its controls. Saved to Home Assistant as automations, like the alarm and
 * thermostat schedules.
 */
export function DeviceAutomations({
  scheduleKey,
  targets,
  device,
  dimmable,
  onBack,
}: {
  /** the entity id, or groupKey() for several lights */
  scheduleKey: string;
  targets?: string[];
  device: string;
  dimmable?: boolean;
  onBack: () => void;
}) {
  const p = usePalette();
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconButton icon="chevronLeft" size={44} onPress={onBack} accessibilityLabel="Back to controls" />
        <View style={{ flex: 1 }}>
          <T v="title" numberOfLines={1}>Automations</T>
          <T v="caption" numberOfLines={1}>{device}</T>
        </View>
      </View>
      <ScheduleList
        kind="power"
        entityId={scheduleKey}
        defaults={{ time: '19:00', device, power: { on: true }, ...(targets?.length ? { targets } : {}) }}
        renderAction={(d, set) => {
          const pw = d.power ?? { on: true };
          return (
            <View style={{ gap: 12 }}>
              <T v="section">Then</T>
              <Segmented<'on' | 'off'>
                value={pw.on ? 'on' : 'off'}
                onChange={(v) => set({ power: { ...pw, on: v === 'on' } })}
                options={[
                  { value: 'on', label: 'Turn on' },
                  { value: 'off', label: 'Turn off' },
                ]}
              />
              {dimmable && pw.on && (
                <View style={{ gap: 8 }}>
                  <T v="section">Brightness</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityLabel="Brightness when it turns on">
                    <Chip label="As before" active={pw.brightness === undefined} onPress={() => set({ power: { on: true } })} />
                    {BRIGHTNESS.map((b) => (
                      <Chip key={b} label={`${b}%`} active={pw.brightness === b} onPress={() => set({ power: { on: true, brightness: b } })} />
                    ))}
                  </View>
                </View>
              )}
              <T v="caption" style={{ color: p.textDim }}>{`${describeAction(d)}${targets && targets.length > 1 ? ` · all ${targets.length} lights` : ''}`}</T>
            </View>
          );
        }}
      />
    </View>
  );
}
