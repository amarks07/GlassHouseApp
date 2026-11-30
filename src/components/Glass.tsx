import { BlurView } from 'expo-blur';
import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';

/**
 * On Android, BlurView can only blur content inside a BlurTargetView, and must
 * not itself be inside that target. The background lives in the target; every
 * glass surface is rendered outside it and points at it through this context.
 */
export type BlurTargetRef = NonNullable<ComponentProps<typeof BlurView>['blurTarget']>;
export const BlurTargetContext = createContext<BlurTargetRef | null>(null);

interface GlassProps {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  /** "on" state: bright, nearly opaque glass with dark content (Apple Home style) */
  active?: boolean;
  /** stronger blur + darker tint for sheets and popups */
  elevated?: boolean;
  pointerEvents?: 'auto' | 'none' | 'box-none' | 'box-only';
}

export function Glass({ children, style, radius = 24, active, elevated, pointerEvents }: GlassProps) {
  const target = useContext(BlurTargetContext);
  const { settings } = useSettings();
  const p = usePalette();
  const g = p.glass[settings.glassStyle];
  const solid = settings.reduceTransparency;
  const light = p.scheme === 'light';

  const fill = active
    ? g.activeFill
    : solid
      ? light
        ? 'rgba(246,246,250,0.97)'
        : 'rgba(40,40,52,0.94)'
      : elevated
        ? p.sheetFill
        : g.fill;

  return (
    <View
      pointerEvents={pointerEvents}
      style={[styles.base, { borderRadius: radius, borderColor: active ? 'rgba(255,255,255,0.9)' : g.border }, light && styles.lightShadow, style]}>
      {!solid && !active && (
        <BlurView
          style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}
          intensity={elevated ? Math.min(100, g.intensity + 30) : g.intensity}
          tint={p.blurTint}
          blurTarget={target ?? undefined}
          blurMethod={Platform.OS === 'android' ? 'dimezisBlurViewSdk31Plus' : undefined}
          pointerEvents="none"
        />
      )}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fill, borderRadius: radius }]} />
      {/* top highlight, the "lit edge" of glass */}
      <View pointerEvents="none" style={[styles.highlight, { borderTopLeftRadius: radius, borderTopRightRadius: radius }]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  lightShadow: { shadowColor: '#3a3a5a', shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 6 } },
  highlight: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
});
