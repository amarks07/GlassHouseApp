import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useTileContentScale } from './tileScale';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';

import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { Enter } from './Enter';
import { HausLoader, LOADER_LIGHT_ON_LIGHT } from './HausLoader';
import { HOLD_MS, useHoldAction } from './holdAction';
import { Icon, type IconName } from './Icon';

/* ---------- haptics ---------- */

export function useHaptic() {
  const { settings } = useSettings();
  return useCallback(
    (kind: 'light' | 'medium' | 'select' = 'light') => {
      if (!settings.haptics || Platform.OS === 'web') return;
      if (kind === 'select') Haptics.selectionAsync().catch(() => {});
      else
        Haptics.impactAsync(kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(
          () => {},
        );
    },
    [settings.haptics],
  );
}

/* ---------- text ---------- */

type Variant = 'hero' | 'title' | 'heading' | 'body' | 'label' | 'caption' | 'section';

const variants: Record<Variant, TextStyle> = {
  hero: { fontSize: 32, fontWeight: '700', letterSpacing: -0.6 },
  title: { fontSize: 22, fontWeight: '700', letterSpacing: -0.3 },
  heading: { fontSize: 17, fontWeight: '700' },
  body: { fontSize: 15, fontWeight: '600', letterSpacing: -0.1 },
  label: { fontSize: 13, fontWeight: '600' },
  caption: { fontSize: 12.5, fontWeight: '500' },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
};

/**
 * Themed text.
 * - `dark`: sits on an "on" tile (bright glass) → dark text in both modes
 * - `media`: sits on a photo/video (camera tiles) → always white
 */
export function T({
  children,
  v = 'body',
  dark,
  media,
  style,
  numberOfLines,
  ...a11y
}: {
  children: ReactNode;
  v?: Variant;
  dark?: boolean;
  media?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
} & Pick<TextProps, 'accessibilityRole' | 'accessibilityLiveRegion' | 'accessibilityLabel' | 'maxFontSizeMultiplier'>) {
  const p = usePalette();
  const k = useTileContentScale();
  const dim = v === 'caption' || v === 'section';
  const color = media
    ? dim
      ? 'rgba(255,255,255,0.75)'
      : '#fff'
    : dark
      ? dim
        ? p.onActiveDim
        : p.onActive
      : v === 'section'
        ? p.textFaint
        : dim
          ? p.textDim
          : p.text;
  return (
    <Text
      numberOfLines={numberOfLines}
      // titles are headings for screen readers; big display text shouldn't scale past the layout
      accessibilityRole={a11y.accessibilityRole ?? (v === 'hero' || v === 'title' ? 'header' : undefined)}
      maxFontSizeMultiplier={a11y.maxFontSizeMultiplier ?? (v === 'hero' ? 1.4 : 2)}
      accessibilityLiveRegion={a11y.accessibilityLiveRegion}
      accessibilityLabel={a11y.accessibilityLabel}
      style={[variants[v], { color }, style, k !== 1 && scaled(StyleSheet.flatten([variants[v], style]) ?? {}, k)]}>
      {children}
    </Text>
  );
}

/** Inside tiles: grow font size (and letter spacing) by the tile content scale. */
function scaled(flat: TextStyle, k: number): TextStyle {
  return { fontSize: (flat.fontSize ?? 15) * k, ...(flat.letterSpacing ? { letterSpacing: flat.letterSpacing * k } : null) };
}

/* ---------- spinners ---------- */

/** The app's loading indicator: the animated Haus Marks mark (see HausLoader). */
export function Spinner({
  size = 'small',
  color,
  style,
  label,
}: {
  size?: 'small' | 'large';
  color?: string;
  style?: StyleProp<ViewStyle>;
  /** Screen reader label; null when the surrounding control already says it's busy. */
  label?: string | null;
}) {
  const p = usePalette();
  return <HausLoader size={size === 'large' ? 40 : 20} color={color ?? p.icon} light={!color && p.scheme === 'light' ? LOADER_LIGHT_ON_LIGHT : undefined} style={style} label={label} />;
}

/** Centered spinner with an optional message — for screens, panels and tiles that are loading. */
export function LoadingBlock({ label, style, media }: { label?: string; style?: StyleProp<ViewStyle>; media?: boolean }) {
  return (
    <View style={[{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 12 }, style]} accessibilityLabel={label ?? 'Loading'}>
      <Spinner size="large" color={media ? '#fff' : undefined} label={null} />
      {label ? (
        <T v="caption" media={media} style={{ textAlign: 'center' }}>
          {label}
        </T>
      ) : null}
    </View>
  );
}

/* ---------- toggle ---------- */

export function Toggle({
  value,
  onChange,
  scale: baseScale = 1,
  loading,
  label,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  scale?: number;
  loading?: boolean;
  /** what the switch controls, for screen readers (Settings rows fill this in from their title) */
  label?: string;
}) {
  const haptic = useHaptic();
  const hold = useHoldAction();
  const { settings } = useSettings();
  const p = usePalette();
  const scale = baseScale * (settings.largeTouchTargets ? 1.15 : 1);
  const w = 50 * scale;
  const h = 30 * scale;
  const k = h - 4 * scale;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, busy: loading }}
      aria-checked={value}
      hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
      onPress={() => {
        haptic('select');
        onChange(!value);
      }}
      onLongPress={hold}
      delayLongPress={HOLD_MS}
      style={{
        width: w,
        height: h,
        borderRadius: h / 2,
        padding: 2 * scale,
        backgroundColor: value ? colors.green : p.scheme === 'light' ? 'rgba(120,120,128,0.3)' : 'rgba(120,120,128,0.45)',
      }}>
      <View
        style={{
          width: k,
          height: k,
          borderRadius: k / 2,
          backgroundColor: '#fff',
          marginLeft: value ? w - k - 4 * scale : 0,
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: '#000',
          shadowOpacity: 0.25,
          shadowRadius: 3,
          shadowOffset: { width: 0, height: 2 },
          elevation: 2,
        }}>
        {loading && <Spinner color="#8e8e93" label={null} style={{ transform: [{ scale: 0.7 * scale }] }} />}
      </View>
    </Pressable>
  );
}

/** A checkbox (44dp touch target), for lists with more than one on/off choice per row. */
export function Checkbox({
  value,
  onChange,
  label,
  disabled,
  showLabel,
  media,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  /** what it controls, for screen readers */
  label: string;
  disabled?: boolean;
  /** write the label beside the box (tapping it works too) */
  showLabel?: boolean;
  /** on the dark camera view, whatever the theme */
  media?: boolean;
}) {
  const haptic = useHaptic();
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      disabled={disabled}
      onPress={() => {
        haptic('select');
        onChange(!value);
      }}
      style={{ flexDirection: 'row', minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: showLabel ? 9 : 0, opacity: disabled ? 0.35 : 1 }}>
      <View
        style={{
          width: 26,
          height: 26,
          borderRadius: 8,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: value ? colors.blueStrong : 'transparent',
          borderWidth: value ? 0 : 2,
          borderColor: p.scheme === 'light' && !media ? 'rgba(60,60,67,0.45)' : 'rgba(255,255,255,0.55)',
        }}>
        {value ? <Icon name="check" size={17} color="#fff" /> : null}
      </View>
      {showLabel ? (
        <T v="label" media={media}>
          {label}
        </T>
      ) : null}
    </Pressable>
  );
}

/* ---------- slider ---------- */

interface SliderProps {
  value: number; // 0–1
  onChange?: (v: number) => void;
  onCommit: (v: number) => void;
  vertical?: boolean;
  thickness?: number;
  color?: string;
  trackStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  /** big "fill" style slider (brightness bars) vs thin track + knob */
  fill?: boolean;
  disabled?: boolean;
  label?: string;
  /** label sits on the fill color; use dark text for light fills */
  labelDark?: boolean;
  trackColors?: string[];
  /** screen-reader name, e.g. "Kitchen brightness" */
  a11yLabel?: string;
}

/**
 * Touch slider: tap anywhere to jump, or drag. Calls onChange live and onCommit
 * when the finger lifts (and every ~250 ms while dragging, so lights follow along).
 */
export function Slider({
  value,
  onChange,
  onCommit,
  vertical,
  thickness = 8,
  color = colors.warm,
  fill,
  style,
  trackStyle,
  disabled,
  label,
  labelDark,
  trackColors,
  a11yLabel,
}: SliderProps) {
  const p = usePalette();
  const [len, setLen] = useState(0);
  const [local, setLocal] = useState(value);
  const dragging = useRef(false);
  const lastCommit = useRef(0);
  const haptic = useHaptic();

  // what the fill shows: follows the finger while dragging, glides when the value changes
  // from outside (a light switched on rises to its brightness, switched off sinks to zero)
  const [shown] = useState(() => new Animated.Value(value));
  useEffect(() => {
    if (dragging.current) return;
    setLocal(value);
    Animated.timing(shown, { toValue: value, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [value, shown]);

  const fromPos = (x: number, y: number) => {
    if (!len) return local;
    const v = vertical ? 1 - y / len : x / len;
    return Math.max(0, Math.min(1, v));
  };

  const set = (v: number, commit: boolean) => {
    setLocal(v);
    shown.stopAnimation();
    shown.setValue(v);
    onChange?.(v);
    const now = Date.now();
    if (commit || now - lastCommit.current > 250) {
      lastCommit.current = now;
      onCommit(v);
    }
  };

  const pan = usePanGesture({
    runOnJS: true,
    enabled: !disabled,
    activeOffsetX: vertical ? undefined : [-6, 6],
    activeOffsetY: vertical ? [-6, 6] : undefined,
    failOffsetY: vertical ? undefined : [-14, 14],
    failOffsetX: vertical ? [-14, 14] : undefined,
    onActivate: (e) => {
      dragging.current = true;
      haptic('select');
      set(fromPos(e.x, e.y), false);
    },
    onUpdate: (e) => set(fromPos(e.x, e.y), false),
    onDeactivate: (e) => {
      dragging.current = false;
      set(fromPos(e.x, e.y), true);
    },
  });
  const tap = useTapGesture({
    runOnJS: true,
    enabled: !disabled,
    onActivate: (e) => {
      haptic('select');
      set(fromPos(e.x, e.y), true);
    },
  });
  const gesture = useExclusiveGestures(pan, tap);

  const onLayout = (e: LayoutChangeEvent) => setLen(vertical ? e.nativeEvent.layout.height : e.nativeEvent.layout.width);
  const pct = `${Math.round(local * 100)}%` as const;
  const fillPct = shown.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'], extrapolate: 'clamp' });
  const a11y = {
    accessible: true,
    accessibilityRole: 'adjustable' as const,
    accessibilityLabel: a11yLabel ?? label,
    accessibilityValue: { min: 0, max: 100, now: Math.round(local * 100), text: pct },
    accessibilityState: { disabled: !!disabled },
    // web needs the ARIA attributes spelled out
    'aria-label': a11yLabel ?? label,
    'aria-valuemin': 0,
    'aria-valuemax': 100,
    'aria-valuenow': Math.round(local * 100),
    'aria-valuetext': pct,
    accessibilityActions: [{ name: 'increment' as const }, { name: 'decrement' as const }],
    onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => {
      if (disabled) return;
      const step = e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1;
      set(Math.max(0, Math.min(1, Math.round((local + step) * 10) / 10)), true);
    },
  };

  if (fill) {
    return (
      <GestureDetector gesture={gesture}>
        <View
          {...a11y}
          onLayout={onLayout}
          style={[
            { backgroundColor: p.track, overflow: 'hidden', borderRadius: 18, opacity: disabled ? 0.4 : 1 },
            vertical ? { justifyContent: 'flex-end' } : { flexDirection: 'row' },
            style,
          ]}>
          <Animated.View style={[{ backgroundColor: color }, vertical ? { height: fillPct, width: '100%' } : { width: fillPct, height: '100%' }]} />
          {label !== undefined && (
            <View pointerEvents="none" style={vertical ? styles.vLabel : styles.hLabel}>
              <T v="heading" dark={labelDark} style={{ fontSize: vertical ? 22 : 15 }}>
                {label}
              </T>
            </View>
          )}
        </View>
      </GestureDetector>
    );
  }

  const knob = 22;
  return (
    <GestureDetector gesture={gesture}>
      <View
        {...a11y}
        onLayout={onLayout}
        hitSlop={{ top: 14, bottom: 14 }}
        style={[{ height: knob + 8, justifyContent: 'center', opacity: disabled ? 0.4 : 1 }, style]}>
        <View
          style={[
            { height: thickness, borderRadius: thickness / 2, backgroundColor: p.track, overflow: 'hidden', flexDirection: 'row' },
            trackStyle,
          ]}>
          {trackColors && trackColors.length >= 2 ? (
            <LinearGradient
              colors={trackColors as [string, string, ...string[]]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={{ flex: 1 }}
            />
          ) : (
            <Animated.View style={{ width: fillPct, backgroundColor: color }} />
          )}
        </View>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.knob,
            {
              width: knob,
              height: knob,
              borderRadius: knob / 2,
              left: len > knob ? shown.interpolate({ inputRange: [0, knob / 2 / len, 1], outputRange: [0, 0, len - knob / 2], extrapolate: 'clamp' }) : 0,
            },
          ]}
        />
      </View>
    </GestureDetector>
  );
}

/* ---------- chips / segmented / buttons ---------- */

export function Chip({
  label,
  active,
  onPress,
  dot,
  icon,
  index = 0,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  dot?: string;
  icon?: IconName;
  /** position in its row, so a row of chips cascades in */
  index?: number;
}) {
  const haptic = useHaptic();
  const p = usePalette();
  // selecting fades the fill instead of snapping
  const [t] = useState(() => new Animated.Value(active ? 1 : 0));
  useEffect(() => {
    Animated.timing(t, { toValue: active ? 1 : 0, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
  }, [active, t]);
  return (
    // every chip animates in with its page (and out when the page or its list changes)
    <Enter index={Math.min(index, 8)}>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityState={{ selected: !!active }}
        aria-pressed={!!active}
        hitSlop={{ top: 2, bottom: 2 }}
        onPress={() => {
          haptic('select');
          onPress?.();
        }}
        style={[
          styles.chip,
          {
            backgroundColor: t.interpolate({ inputRange: [0, 1], outputRange: [p.surface, p.selected] }),
            borderColor: t.interpolate({ inputRange: [0, 1], outputRange: [p.border, p.selected] }),
          },
        ]}>
        {dot && <View style={[styles.dot, { backgroundColor: dot }]} />}
        {icon && <Icon name={icon} size={16} color={active ? p.onSelected : p.icon} />}
        <Text style={[variants.label, { color: active ? p.onSelected : p.text }]}>{label}</Text>
      </AnimatedPressable>
    </Enter>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Segmented<V extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const haptic = useHaptic();
  const p = usePalette();
  return (
    <View style={[styles.seg, { backgroundColor: p.scheme === 'light' ? 'rgba(120,120,128,0.16)' : 'rgba(120,120,128,0.3)' }, style]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            aria-pressed={on}
            onPress={() => {
              haptic('select');
              onChange(o.value);
            }}
            style={[styles.segItem, on && { backgroundColor: p.scheme === 'light' ? '#fff' : 'rgba(255,255,255,0.9)' }]}>
            <Text numberOfLines={1} style={[variants.label, { color: on ? colors.dark : p.text }]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function IconButton({
  icon,
  onPress,
  size = 44,
  tint,
  color,
  accessibilityLabel,
  accessibilityHint,
}: {
  icon: IconName;
  onPress?: () => void;
  size?: number;
  tint?: string;
  color?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}) {
  const haptic = useHaptic();
  const hold = useHoldAction();
  const p = usePalette();
  // never smaller than 40 to look at or 48 to touch
  const visual = Math.max(40, size);
  const slop = Math.max(4, Math.ceil((48 - visual) / 2));
  const disabled = !onPress;
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={slop}
      onPress={() => {
        haptic();
        onPress?.();
      }}
      onLongPress={hold}
      delayLongPress={HOLD_MS}
      style={({ pressed }) => ({
        width: visual,
        height: visual,
        borderRadius: visual / 2,
        backgroundColor: tint ?? p.surfaceStrong,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.35 : pressed ? 0.7 : 1,
      })}>
      <Icon name={icon} size={visual * 0.45} color={color ?? p.icon} />
    </Pressable>
  );
}

export function Button({
  label,
  onPress,
  kind = 'glass',
  icon,
  scale = 1,
  style,
  loading,
  disabled,
  accessibilityLabel,
  accessibilityHint,
}: {
  label: string;
  onPress?: () => void;
  kind?: 'glass' | 'primary' | 'white' | 'warn' | 'danger';
  icon?: IconName;
  scale?: number;
  style?: StyleProp<ViewStyle>;
  loading?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}) {
  const haptic = useHaptic();
  const hold = useHoldAction();
  const p = usePalette();
  // fills chosen so the label always meets WCAG AA contrast
  const bg = { glass: p.surfaceStrong, primary: colors.blueStrong, white: p.selected, warn: colors.orange, danger: colors.redStrong }[kind];
  const fg = kind === 'glass' ? p.text : kind === 'white' ? p.onSelected : kind === 'warn' ? colors.dark : '#fff';
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      disabled={inactive}
      onPress={() => {
        haptic();
        onPress?.();
      }}
      onLongPress={hold}
      delayLongPress={HOLD_MS}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bg,
          opacity: inactive ? 0.45 : pressed ? 0.75 : 1,
          minHeight: 44 * scale,
          paddingHorizontal: 16 * scale,
          borderRadius: 22 * scale,
          gap: 8 * scale,
        },
        style,
      ]}>
      {loading ? <Spinner color={fg} label={null} /> : icon ? <Icon name={icon} size={16 * scale} color={fg} /> : null}
      <Text style={[variants.label, { color: fg, fontSize: 13 * scale }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * Round icon "bubble" used on tiles. `color` undefined → neutral (theme-aware).
 * `loading` swaps the icon for a spinner while a command is in flight.
 */
export function Bubble({
  icon,
  color,
  iconColor,
  size: baseSize = 38,
  loading,
}: {
  icon: IconName | string;
  color?: string;
  iconColor?: string;
  size?: number;
  loading?: boolean;
}) {
  const p = usePalette();
  const k = useTileContentScale();
  const size = baseSize * k;
  const fg = iconColor ?? (color ? '#fff' : p.icon);
  // the fill fades between colors (a light turning on warms up, turning off cools down)
  const target = color ?? p.bubbleIdle;
  const [colors2, setColors2] = useState({ from: target, to: target });
  const [t] = useState(() => new Animated.Value(1));
  if (colors2.to !== target) setColors2({ from: colors2.to, to: target });
  useEffect(() => {
    t.setValue(0);
    Animated.timing(t, { toValue: 1, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
  }, [colors2.to, t]);
  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors2.from === colors2.to ? target : t.interpolate({ inputRange: [0, 1], outputRange: [colors2.from, colors2.to] }),
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      {loading ? <Spinner color={fg} label={null} /> : <Icon name={icon} size={baseSize * 0.55} color={fg} />}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  knob: {
    position: 'absolute',
    backgroundColor: '#fff',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  vLabel: { position: 'absolute', top: 18, left: 0, right: 0, alignItems: 'center' },
  hLabel: { position: 'absolute', left: 14, top: 0, bottom: 0, justifyContent: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    minHeight: 40,
    borderRadius: 20,
    borderWidth: 1,
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  seg: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  segItem: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 9, paddingHorizontal: 6 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
});
