import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { T, useHaptic } from '@/components/controls';
import { HOLD_MS, useHoldAction } from '@/components/holdAction';
import { Icon, type IconName } from '@/components/Icon';
import { usePalette } from '@/state/theme';

export interface ModeOption<V extends string> {
  value: V;
  label: string;
  icon: IconName;
  /** fill color when selected (defaults to the selected color) */
  color?: string;
}

/**
 * A row of tall buttons, each an icon over a label — for picking one mode (alarm, HVAC, fan).
 * Behaves as a radio group for screen readers.
 */
export function ModeButtons<V extends string>({
  value,
  options,
  onChange,
  label,
  compact,
  style,
}: {
  value: V | undefined;
  options: ModeOption<V>[];
  onChange: (v: V) => void;
  label: string;
  /** shorter buttons for small tiles */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  const haptic = useHaptic();
  const hold = useHoldAction();
  return (
    <View style={[{ flexDirection: 'row', gap: 8 }, style]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        const fill = o.color ?? p.selected;
        return (
          <Pressable
            key={o.value}
            onPress={() => {
              haptic('select');
              onChange(o.value);
            }}
            onLongPress={hold}
            delayLongPress={HOLD_MS}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ checked: on }}
            aria-checked={on}
            style={({ pressed }) => ({
              flex: 1,
              minWidth: 0,
              minHeight: compact ? 56 : 76,
              borderRadius: compact ? 14 : 18,
              paddingVertical: compact ? 6 : 10,
              paddingHorizontal: 4,
              alignItems: 'center',
              justifyContent: 'center',
              gap: compact ? 2 : 6,
              backgroundColor: on ? fill : pressed ? p.surfaceStrong : p.surface,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            })}>
            <Icon name={o.icon} size={compact ? 18 : 24} color={on ? (o.color ? '#fff' : p.onSelected) : p.icon} />
            <T v="label" numberOfLines={1} style={{ fontSize: compact ? 11.5 : 13, color: on ? (o.color ? '#fff' : p.onSelected) : p.text }}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}
