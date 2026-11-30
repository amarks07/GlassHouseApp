import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Glass } from '@/components/Glass';
import { useHaptic } from '@/components/controls';
import type { WidgetConfig } from '@/state/dashboards';

export interface WidgetProps {
  config: WidgetConfig;
  /** footprint in grid cells */
  w: number;
  h: number;
  /** tile size in px */
  width: number;
  height: number;
  editing: boolean;
}

export function tileScale(width: number, height: number) {
  return Math.min(2.2, Math.max(1, Math.min(width / 220, height / 130)));
}

/** Glass tile frame that handles tap / press-and-hold. Disabled while editing (the grid owns gestures then). */
export function TileShell({
  children,
  active,
  onPress,
  onLongPress,
  editing,
  flush,
  style,
  accessibilityLabel,
}: {
  children: ReactNode;
  active?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  editing: boolean;
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const haptic = useHaptic();
  return (
    <Glass active={active} radius={24} style={[StyleSheet.absoluteFill, style]}>
      <Pressable
        accessibilityLabel={accessibilityLabel}
        disabled={editing}
        delayLongPress={450}
        onPress={onPress}
        onLongPress={
          onLongPress
            ? () => {
                haptic('medium');
                onLongPress();
              }
            : undefined
        }
        style={({ pressed }) => [styles.press, !flush && styles.pad, { opacity: pressed && !editing ? 0.85 : 1 }]}>
        <View pointerEvents={editing ? 'none' : 'box-none'} style={{ flex: 1 }}>
          {children}
        </View>
      </Pressable>
    </Glass>
  );
}

export const styles = StyleSheet.create({
  press: { flex: 1 },
  pad: { padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grow: { flex: 1 },
});
