import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useLook } from '@/state/look';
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
  const look = useLook();
  const g = p.glass[look.glassStyle];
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
      style={[
        styles.base,
        { borderRadius: radius, borderColor: active ? 'rgba(255,255,255,0.9)' : g.border },
        // depth: the pane floats a little above the background
        { boxShadow: light ? '0 8px 24px rgba(58,58,90,0.14)' : elevated ? '0 30px 60px rgba(0,0,0,0.4)' : '0 10px 30px rgba(8,8,30,0.22)' },
        style,
      ]}>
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
      {/* light falling on the top of the pane: a soft sheen that fades out by mid-height */}
      {!solid && (
        <LinearGradient
          pointerEvents="none"
          colors={[active ? 'rgba(255,255,255,0.35)' : light ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.13)', 'rgba(255,255,255,0)']}
          locations={[0, 0.55]}
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
        />
      )}
      {/* the lit edge: a 1px inner highlight that follows the rounded corners (Figma: inset 0 1px 0) */}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: radius,
            boxShadow: `inset 0 1px 0 ${active ? 'rgba(255,255,255,0.95)' : light ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.42)'}, inset 0 -1px 0 ${light ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.06)'}`,
          },
        ]}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
});
