import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled?.()
  .then((v) => (reduceMotion = v))
  .catch(() => {});
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => (reduceMotion = v));

/** appear: animate in on mount (items added after the list first showed) */
type Entry<T> = { key: string; item: T; leaving: boolean; appear: boolean };

/**
 * Keyed list with enter + exit animations: items added later fade/rise in, items removed
 * (a filter changed, an event was deleted) fade out and collapse before they're dropped.
 * Removed items stay where they were while they leave. Respects reduce motion.
 */
export function Presence<T>({
  items,
  keyOf,
  children: render,
  itemStyle,
  appearOnMount,
  stagger = 0,
  delay = 0,
}: {
  items: T[];
  keyOf: (item: T) => string;
  children: (item: T, index: number) => ReactNode;
  itemStyle?: StyleProp<ViewStyle>;
  /** animate the first items in too (one after another with `stagger` ms), not just later ones */
  appearOnMount?: boolean;
  stagger?: number;
  /** wait before the first item starts (e.g. until its card has risen in) */
  delay?: number;
}) {
  const [list, setList] = useState<Entry<T>[]>(() => items.map((item) => ({ key: keyOf(item), item, leaving: false, appear: !!appearOnMount })));
  const [prev, setPrev] = useState(items);
  // derive the rendered list when the items change (setState during render, not in an effect)
  if (prev !== items) {
    setPrev(items);
    const keys = new Set(items.map(keyOf));
    const had = new Set(list.map((x) => x.key));
    const next: Entry<T>[] = items.map((item) => {
      const key = keyOf(item);
      return { key, item, leaving: false, appear: !had.has(key) || !!list.find((x) => x.key === key && x.leaving) };
    });
    list.forEach((old, i) => {
      if (!keys.has(old.key)) next.splice(Math.min(i, next.length), 0, { ...old, leaving: true });
    });
    setList(next);
  }
  const gone = (key: string) => setList((l) => l.filter((x) => !(x.key === key && x.leaving)));

  let shown = 0;
  return (
    <>
      {list.map((x) => (
        <PresenceItem key={x.key} leaving={x.leaving} appear={x.appear} wait={x.leaving ? 0 : delay + Math.min(shown, 10) * stagger} onGone={() => gone(x.key)} style={itemStyle}>
          {render(x.item, x.leaving ? -1 : shown++)}
        </PresenceItem>
      ))}
    </>
  );
}

function PresenceItem({ leaving, appear, wait, onGone, children, style }: { leaving: boolean; appear: boolean; wait: number; onGone: () => void; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  // items there from the start are already in place (the page's own entry animation covers them)
  const [v] = useState(() => new Animated.Value(appear ? 0 : 1));
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const anim = Animated.timing(v, {
      toValue: leaving ? 0 : 1,
      duration: reduceMotion ? 120 : leaving ? 260 : 340,
      delay: reduceMotion || leaving ? 0 : wait,
      easing: leaving ? Easing.in(Easing.cubic) : Easing.out(Easing.cubic),
      // height can't use the native driver; keep everything on JS so they stay in sync
      useNativeDriver: false,
    });
    anim.start(({ finished }) => {
      if (finished && leaving) onGone();
    });
    return () => anim.stop();
    // onGone changes identity each render; only (re)run when leaving flips
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving, v]);

  const onLayout = (e: LayoutChangeEvent) => {
    if (!leaving) setHeight(e.nativeEvent.layout.height);
  };
  return (
    <Animated.View
      onLayout={onLayout}
      pointerEvents={leaving ? 'none' : 'auto'}
      importantForAccessibility={leaving ? 'no-hide-descendants' : 'auto'}
      accessibilityElementsHidden={leaving}
      style={[
        style,
        {
          opacity: v,
          transform: reduceMotion
            ? []
            : [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [leaving ? -6 : 14, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }],
        },
        // collapse while leaving so the items below slide up into the gap
        leaving && height !== null && { height: v.interpolate({ inputRange: [0, 1], outputRange: [0, height] }), overflow: 'hidden' },
      ]}>
      {children}
    </Animated.View>
  );
}
