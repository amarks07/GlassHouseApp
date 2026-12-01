import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

export type WeatherFxKind = 'rain' | 'snow' | 'storm';

/** Home Assistant weather condition → effect. */
export function fxForCondition(state: string | undefined): WeatherFxKind | null {
  switch (state) {
    case 'rainy':
    case 'pouring':
      return 'rain';
    case 'lightning':
    case 'lightning-rainy':
      return 'storm';
    case 'snowy':
    case 'snowy-rainy':
    case 'hail':
      return 'snow';
    default:
      // only precipitation is animated; clear, cloudy, foggy or windy skies stay calm
      return null;
  }
}

const native = Platform.OS !== 'web';
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduce);
    return () => sub?.remove();
  }, []);
  return reduce;
}

/**
 * One looping 0→1 value with its own speed. `phase` starts it part-way through, so things
 * that drift slowly (clouds, fog) are already spread across the screen when it appears.
 */
function useLoop(duration: number, delay: number, still: boolean, phase = 0) {
  const [v] = useState(() => new Animated.Value(phase));
  useEffect(() => {
    if (still) return;
    let loop: Animated.CompositeAnimation | null = null;
    const first = Animated.timing(v, { toValue: 1, duration: duration * (1 - phase), easing: Easing.linear, useNativeDriver: native });
    const t = setTimeout(
      () =>
        first.start(({ finished }) => {
          if (!finished) return;
          v.setValue(0);
          loop = Animated.loop(Animated.timing(v, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: native }));
          loop.start();
        }),
      delay,
    );
    return () => {
      clearTimeout(t);
      first.stop();
      loop?.stop();
    };
  }, [v, duration, delay, still, phase]);
  return v;
}

function Drop({ x, len, speed, delay, h, still, wind }: { x: number; len: number; speed: number; delay: number; h: number; still: boolean; wind: number }) {
  const v = useLoop(speed, delay, still);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: x,
        top: -len,
        width: 1.5,
        height: len,
        borderRadius: 1,
        backgroundColor: 'rgba(200,220,255,0.55)',
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, h + len * 2] }) },
          { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, wind] }) },
          { rotate: `${-Math.atan2(wind, h) * (180 / Math.PI)}deg` },
        ],
      }}
    />
  );
}

function Flake({ x, size, speed, delay, h, still, sway }: { x: number; size: number; speed: number; delay: number; h: number; still: boolean; sway: number }) {
  const v = useLoop(speed, delay, still);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: x,
        top: -size,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: 'rgba(255,255,255,0.85)',
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, h + size * 2] }) },
          { translateX: v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, sway, 0, -sway, 0] }) },
        ],
      }}
    />
  );
}



function Lightning({ still }: { still: boolean }) {
  const [flash] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) return;
    let t: ReturnType<typeof setTimeout>;
    const strike = () => {
      // a soft brightening of the sky that fades out — no hard white strobe
      const peak = rand(0.08, 0.16);
      Animated.sequence([
        Animated.timing(flash, { toValue: peak, duration: 120, easing: Easing.out(Easing.quad), useNativeDriver: native }),
        Animated.timing(flash, { toValue: 0, duration: 900, easing: Easing.in(Easing.quad), useNativeDriver: native }),
      ]).start();
      t = setTimeout(strike, rand(12000, 30000));
    };
    t = setTimeout(strike, rand(4000, 9000));
    return () => clearTimeout(t);
  }, [flash, still]);
  // understated: one gentle flash every 12–30 seconds, none with reduce motion
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#dfe8ff', opacity: flash }]} />;
}


/**
 * Animated precipitation behind the screensaver clock: rain, snow, or rain with an occasional
 * soft lightning flash. Purely decorative (hidden from screen readers) and calmed to a still
 * picture when reduce motion is on.
 */
export function WeatherFx({ kind }: { kind: WeatherFxKind }) {
  const { width: w, height: h } = useWindowDimensions();
  const still = useReduceMotion();
  const [seed] = useState(() => ({
    drops: Array.from({ length: 70 }, () => ({ x: rand(-40, w + 40), len: rand(14, 30), speed: rand(700, 1200), delay: rand(0, 1200) })),
    flakes: Array.from({ length: 55 }, () => ({ x: rand(0, w), size: rand(3, 7), speed: rand(7000, 13000), delay: rand(0, 9000), sway: rand(14, 34) })),
  }));
  const rainy = kind === 'rain' || kind === 'storm';
  const shown = still ? 0.35 : 1;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden', opacity: shown }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {rainy && seed.drops.map((d, i) => <Drop key={i} {...d} h={h} still={still} wind={kind === 'storm' ? -55 : -25} />)}
      {kind === 'snow' && seed.flakes.map((f, i) => <Flake key={i} {...f} h={h} still={still} />)}
      {kind === 'storm' && <Lightning still={still} />}
    </View>
  );
}
