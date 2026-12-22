import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { IconButton, T, useHaptic } from '@/components/controls';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { dayKey, monthGrid, sameDay, startOfDay } from './dates';

/** A small month calendar for picking one day. Days before `min` can't be picked. */
export function DayPicker({ value, min, onPick, label }: { value: Date; min?: Date; onPick: (d: Date) => void; label: string }) {
  const p = usePalette();
  const haptic = useHaptic();
  const { settings } = useSettings();
  const [today] = useState(() => startOfDay(new Date()));
  const [month, setMonth] = useState(() => new Date(value.getFullYear(), value.getMonth(), 1));
  const grid = monthGrid(month.getFullYear(), month.getMonth(), settings.calendarWeekStart);
  const firstDay = min && startOfDay(min);
  const todayColor = p.scheme === 'dark' ? '#7cc4ff' : colors.blue;
  const turn = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));

  return (
    <View accessibilityLabel={label} style={{ borderRadius: 18, backgroundColor: p.surfaceSoft, padding: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <T v="heading" accessibilityLiveRegion="polite" style={{ flex: 1, paddingLeft: 6 }}>{month.toLocaleDateString([], { month: 'long', year: 'numeric' })}</T>
        <IconButton icon="chevronLeft" size={44} onPress={() => turn(-1)} accessibilityLabel="Previous month" />
        <IconButton icon="chevronRight" size={44} onPress={() => turn(1)} accessibilityLabel="Next month" />
      </View>
      <View style={{ flexDirection: 'row' }}>
        {grid.slice(0, 7).map((d) => (
          <T key={d.getDay()} v="section" maxFontSizeMultiplier={1.3} style={{ flex: 1, textAlign: 'center', marginBottom: 2 }}>{d.toLocaleDateString([], { weekday: 'narrow' })}</T>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {grid.map((d) => {
          const selected = sameDay(d, value);
          const isToday = sameDay(d, today);
          const disabled = !!firstDay && d < firstDay;
          return (
            <Pressable
              key={dayKey(d)}
              disabled={disabled}
              onPress={() => {
                haptic('select');
                onPick(d);
              }}
              accessibilityRole="button"
              accessibilityLabel={d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
              accessibilityState={{ selected, disabled }}
              style={({ pressed }) => ({ width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: selected ? p.selected : 'transparent',
                  borderWidth: isToday && !selected ? 2 : 0,
                  borderColor: todayColor,
                }}>
                <T
                  v="body"
                  maxFontSizeMultiplier={1.3}
                  style={{ color: selected ? p.onSelected : isToday ? todayColor : p.text, opacity: disabled ? 0.3 : selected || d.getMonth() === month.getMonth() ? 1 : 0.6 }}>
                  {d.getDate()}
                </T>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
