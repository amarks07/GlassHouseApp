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
  // "Minimized glass" (Display & app): the original even edge, a flatter sheen, lighter shadows
  const min = settings.minimizedGlass;

  const fill = active ? g.activeFill : solid ? (light ? 'rgba(246,246,250,0.97)' : 'rgba(40,40,52,0.94)') : elevated ? p.sheetFill : g.fill;

  return (
    <View
      pointerEvents={pointerEvents}
      style={[
        styles.base,
        { borderRadius: radius },
        min
          ? // minimized: a thin, even edge and only a light shadow
            {
              borderWidth: StyleSheet.hairlineWidth * 2,
              borderColor: active ? 'rgba(255,255,255,0.9)' : g.border,
              boxShadow: light ? '0 4px 12px rgba(58,58,90,0.10)' : elevated ? '0 16px 36px rgba(0,0,0,0.3)' : '0 4px 14px rgba(8,8,30,0.14)',
            }
          : // depth: the pane is lifted off the background by a soft shadow (no outline)
            { boxShadow: light ? '0 12px 30px rgba(58,58,90,0.16)' : elevated ? '0 30px 60px rgba(0,0,0,0.42)' : '0 14px 34px rgba(8,8,30,0.28)' },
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
          colors={
            min
              ? [active ? 'rgba(255,255,255,0.18)' : light ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.06)', 'rgba(255,255,255,0)']
              : [active ? 'rgba(255,255,255,0.35)' : light ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.13)', 'rgba(255,255,255,0)']
          }
          locations={min ? [0, 0.4] : [0, 0.55]}
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
        />
      )}
      {/* "liquid" edge: no stroke — the light lives inside the glass. A crisp top
          highlight, a soft inner glow around the rim and a darker bottom inner edge
          give the pane thickness. */}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: radius,
            boxShadow: min
              ? // minimized: the original 1px top highlight only
                `inset 0 1px 0 ${active ? 'rgba(255,255,255,0.95)' : light ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.42)'}, inset 0 -1px 0 ${light ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.06)'}`
              : [
                  `inset 0 1.5px 0 ${active ? 'rgba(255,255,255,0.95)' : light ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.55)'}`,
                  `inset 0 0 14px ${active ? 'rgba(255,255,255,0.5)' : light ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.14)'}`,
                  `inset 0 -2px 4px ${light ? 'rgba(58,58,90,0.12)' : active ? 'rgba(0,0,0,0.12)' : 'rgba(0,0,0,0.28)'}`,
                ].join(', '),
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
  },
});
