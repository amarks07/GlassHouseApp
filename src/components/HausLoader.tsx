import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { loopingAnimations } from '@/state/flags';

/**
 * The Haus Marks loader: the app icon's "HM roof" mark (a roof over an M, with a warm light
 * under the peak). While loading, the M rises into place under the roof, holds, then fades and
 * rises again, and the light breathes. With Reduce motion on it shows the still mark.
 * Shapes match assets/icon-src/make.py (100-unit box here, 1024 there).
 *
 * Only opacity and transforms animate, on plain Views, so it runs on the native driver and,
 * on web, without re-rendering React every frame (animating SVG props did both, and slowed
 * screens that show several loaders at once).
 */
const ROOF = 'M16 42 L50 14 L84 42';
const M = 'M24 84 V52 L50 72 L76 52 V84';
export const LOADER_LIGHT = '#ffd37a';
/** the warm light on light backgrounds, where the icon's pale yellow washes out */
export const LOADER_LIGHT_ON_LIGHT = '#d98e04';
const CYCLE_MS = 1800;
// the band the M lives in (100-unit box): it rises from below this band's bottom edge
const M_TOP = 46;
const M_BAND = 43;
const STROKE = 7; // ≈ 1.4dp at 20dp, still visible

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => alive && setReduce(v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub?.remove();
    };
  }, []);
  return reduce;
}

export function HausLoader({
  size = 40,
  color = '#ffffff',
  light = LOADER_LIGHT,
  label = 'Loading',
  style,
}: {
  size?: number;
  color?: string;
  light?: string;
  /** Spoken by screen readers. Pass null when a parent already announces the loading state. */
  label?: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  const reduce = useReduceMotion() || !loopingAnimations;
  const [t] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduce) {
      t.setValue(0.6);
      return;
    }
    t.setValue(0);
    const loop = Animated.loop(
      Animated.timing(t, { toValue: 1, duration: CYCLE_MS, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, t]);

  const u = size / 100;
  const band = M_BAND * u;
  const rise = t.interpolate({ inputRange: [0, 0.45, 1], outputRange: [band, 0, 0], extrapolate: 'clamp' });
  const mOpacity = t.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' });
  const lightOpacity = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.45, 1] });
  const lightScale = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.8, 1] });
  const dot = 12 * u;

  return (
    <View
      style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}
      accessible={label !== null}
      accessibilityRole={label === null ? undefined : 'progressbar'}
      accessibilityLabel={label ?? undefined}
      importantForAccessibility={label === null ? 'no-hide-descendants' : 'yes'}
      testID="haus-loader">
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Path d={ROOF} fill="none" stroke={color} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
        {/* the M, clipped to its band so it can rise into place */}
        <View style={{ position: 'absolute', left: 0, top: M_TOP * u, width: size, height: band, overflow: 'hidden' }}>
          <Animated.View
            style={{
              position: 'absolute',
              left: 0,
              top: -M_TOP * u,
              width: size,
              height: size,
              opacity: reduce ? 1 : mOpacity,
              transform: [{ translateY: reduce ? 0 : rise }],
            }}>
            <Svg width={size} height={size} viewBox="0 0 100 100">
              <Path d={M} fill="none" stroke={color} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Animated.View>
        </View>
        <Animated.View
          style={{
            position: 'absolute',
            left: 50 * u - dot / 2,
            top: 35 * u - dot / 2,
            width: dot,
            height: dot,
            borderRadius: dot / 2,
            backgroundColor: light,
            opacity: reduce ? 1 : lightOpacity,
            transform: [{ scale: reduce ? 1 : lightScale }],
          }}
        />
      </View>
    </View>
  );
}
