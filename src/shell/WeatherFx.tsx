import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

export type WeatherFxKind = 'rain' | 'snow' | 'storm' | 'clouds' | 'fog' | 'sun' | 'stars' | 'wind';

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
    case 'cloudy':
    case 'partlycloudy':
      return 'clouds';
    case 'fog':
      return 'fog';
    case 'sunny':
      return 'sun';
    case 'clear-night':
      return 'stars';
    case 'windy':
    case 'windy-variant':
      return 'wind';
    default:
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

function Cloud({ y, size, speed, delay, w, still, opacity, phase = 0 }: { y: number; size: number; speed: number; delay: number; w: number; still: boolean; opacity: number; phase?: number }) {
  const v = useLoop(speed, delay, still, phase);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: y,
        left: -size * 1.6,
        width: size * 1.6,
        height: size * 0.7,
        opacity,
        transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, w + size * 3.2] }) }],
      }}>
      {/* a puffy cloud: a flat base and three overlapping puffs */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: size * 0.3, borderRadius: size, backgroundColor: '#fff' }} />
      <View style={{ position: 'absolute', left: size * 0.15, bottom: size * 0.08, width: size * 0.55, height: size * 0.45, borderRadius: size, backgroundColor: '#fff' }} />
      <View style={{ position: 'absolute', left: size * 0.5, bottom: size * 0.12, width: size * 0.7, height: size * 0.58, borderRadius: size, backgroundColor: '#fff' }} />
      <View style={{ position: 'absolute', left: size * 1.0, bottom: size * 0.06, width: size * 0.45, height: size * 0.36, borderRadius: size, backgroundColor: '#fff' }} />
    </Animated.View>
  );
}

function Star({ x, y, size, speed, delay, still }: { x: number; y: number; size: number; speed: number; delay: number; still: boolean }) {
  const v = useLoop(speed, delay, still);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: size,
        height: size,
        borderRadius: size,
        backgroundColor: '#fff',
        opacity: still ? 0.7 : v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.25, 1, 0.25] }),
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
      Animated.sequence([
        Animated.timing(flash, { toValue: 0.5, duration: 60, useNativeDriver: native }),
        Animated.timing(flash, { toValue: 0.05, duration: 90, useNativeDriver: native }),
        Animated.timing(flash, { toValue: 0.35, duration: 50, useNativeDriver: native }),
        Animated.timing(flash, { toValue: 0, duration: 500, useNativeDriver: native }),
      ]).start();
      t = setTimeout(strike, rand(5000, 14000));
    };
    t = setTimeout(strike, 2500);
    return () => clearTimeout(t);
  }, [flash, still]);
  // never a strobe: at most one double flash every few seconds, and none with reduce motion
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#dfe8ff', opacity: flash }]} />;
}

function SunGlow({ w, still }: { w: number; still: boolean }) {
  const v = useLoop(9000, 0, still);
  const size = Math.max(320, w * 0.55);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        top: -size * 0.45,
        right: -size * 0.3,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: 'rgba(255,214,120,0.22)',
        transform: [{ scale: still ? 1 : v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.92, 1.06, 0.92] }) }],
      }}
    />
  );
}

/**
 * Gentle animated weather behind the screensaver clock: rain, snow, a thunderstorm, drifting
 * clouds or fog, a warm sun glow, or twinkling stars at night. Purely decorative (hidden from
 * screen readers) and calmed to a still picture when reduce motion is on.
 */
export function WeatherFx({ kind }: { kind: WeatherFxKind }) {
  const { width: w, height: h } = useWindowDimensions();
  const still = useReduceMotion();
  const [seed] = useState(() => ({
    drops: Array.from({ length: 70 }, () => ({ x: rand(-40, w + 40), len: rand(14, 30), speed: rand(700, 1200), delay: rand(0, 1200) })),
    flakes: Array.from({ length: 55 }, () => ({ x: rand(0, w), size: rand(3, 7), speed: rand(7000, 13000), delay: rand(0, 9000), sway: rand(14, 34) })),
    clouds: Array.from({ length: 6 }, (_, i) => ({ y: rand(0, h * 0.45), size: rand(140, 280), speed: rand(60000, 110000), delay: 0, phase: (i + rand(0, 0.6)) / 6 })),
    fog: Array.from({ length: 5 }, (_, i) => ({ y: h * (0.25 + i * 0.14), size: rand(500, 900), speed: rand(50000, 90000), delay: 0, phase: rand(0, 1) })),
    stars: Array.from({ length: 70 }, () => ({ x: rand(0, w), y: rand(0, h * 0.7), size: rand(1, 2.6), speed: rand(2500, 6000), delay: rand(0, 4000) })),
    streaks: Array.from({ length: 18 }, () => ({ y: rand(0, h), size: rand(120, 260), speed: rand(1800, 3200), delay: rand(0, 3000) })),
  }));
  const rainy = kind === 'rain' || kind === 'storm';
  const shown = still ? 0.35 : 1;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden', opacity: shown }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {kind === 'sun' && <SunGlow w={w} still={still} />}
      {kind === 'stars' && seed.stars.map((s, i) => <Star key={i} {...s} still={still} />)}
      {(kind === 'clouds' || rainy) && seed.clouds.map((c, i) => <Cloud key={i} {...c} w={w} still={still} opacity={rainy ? 0.08 : 0.12} />)}
      {kind === 'fog' && seed.fog.map((c, i) => <Cloud key={i} {...c} w={w} still={still} opacity={0.08} />)}
      {rainy && seed.drops.map((d, i) => <Drop key={i} {...d} h={h} still={still} wind={kind === 'storm' ? -90 : -30} />)}
      {kind === 'snow' && seed.flakes.map((f, i) => <Flake key={i} {...f} h={h} still={still} />)}
      {kind === 'wind' &&
        seed.streaks.map((s, i) => <Cloud key={i} y={s.y} size={s.size * 0.25} speed={s.speed} delay={s.delay} w={w} still={still} opacity={0.12} />)}
      {kind === 'storm' && <Lightning still={still} />}
    </View>
  );
}
