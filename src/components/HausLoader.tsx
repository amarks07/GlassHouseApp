import { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { loopingAnimations } from "@/state/flags";

/**
 * The Haus Marks loader: the app icon's "HM roof" mark (a roof over an M, with a warm light
 * under the peak). While loading, the M draws itself in, holds, then fades and draws again,
 * and the light breathes. With Reduce motion on it shows the still mark.
 * Shapes match assets/icon-src/make.py (100-unit box here, 1024 there).
 */
const ROOF = "M16 42 L50 14 L84 42";
const M = "M24 84 V52 L50 72 L76 52 V84";
const M_LENGTH = 130; // 32 + 2 × √(26² + 20²) + 32, rounded up
export const LOADER_LIGHT = "#ffd37a";
const CYCLE_MS = 1800;

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => alive && setReduce(v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.(
      "reduceMotionChanged",
      setReduce,
    );
    return () => {
      alive = false;
      sub?.remove();
    };
  }, []);
  return reduce;
}

export function HausLoader({
  size = 40,
  color = "#ffffff",
  light = LOADER_LIGHT,
  label = "Loading",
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
    // SVG props can't use the native driver
    const loop = Animated.loop(
      Animated.timing(t, {
        toValue: 1,
        duration: CYCLE_MS,
        easing: Easing.linear,
        useNativeDriver: false,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, t]);

  const dash = t.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [M_LENGTH, 0, 0],
    extrapolate: "clamp",
  });
  const mOpacity = t.interpolate({
    inputRange: [0, 0.85, 1],
    outputRange: [1, 1, 0],
    extrapolate: "clamp",
  });
  const lightOpacity = t.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0.45, 1],
  });
  // stroke stays visible at 20dp: 7 units of 100 ≈ 1.4dp
  const stroke = 7;

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
      accessible={label !== null}
      accessibilityRole={label === null ? undefined : "progressbar"}
      accessibilityLabel={label ?? undefined}
      importantForAccessibility={label === null ? "no-hide-descendants" : "yes"}
      testID="haus-loader"
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path
          d={ROOF}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <AnimatedPath
          d={M}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={[M_LENGTH, M_LENGTH]}
          strokeDashoffset={reduce ? 0 : dash}
          opacity={reduce ? 1 : mOpacity}
        />
        <AnimatedCircle
          cx={50}
          cy={35}
          r={6}
          fill={light}
          opacity={reduce ? 1 : lightOpacity}
        />
      </Svg>
    </View>
  );
}
