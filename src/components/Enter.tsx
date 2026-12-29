import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Entry animations for tiles and cards.
 *  - 'rise'        app opened, woke from the screensaver, or a tab was tapped: tiles fade up, staggered
 *  - 'from-right'  swiped to the next tab / dashboard: each tile slides in from the right on its own
 *  - 'from-left'   swiped back: from the left
 * Respects the system "reduce motion" setting (just a short fade).
 */
export type EntryKind = 'rise' | 'from-right' | 'from-left';

let entry: { kind: EntryKind; seq: number; out?: boolean; held?: boolean } = { kind: 'rise', seq: 0 };
const listeners = new Set<() => void>();
export function playEntry(kind: EntryKind) {
  // while the launch screen holds the entry, tiles stay hidden; the release plays 'rise'
  entry = { kind, seq: entry.seq + 1, held: entry.held };
  listeners.forEach((l) => l());
}

/**
 * The launch screen holds every <Enter> hidden while it's up, so the dashboard doesn't animate
 * in underneath it. Releasing (once the launch screen has faded out) plays the 'rise' entry.
 */
export function holdEntry() {
  if (entry.held) return;
  entry = { ...entry, seq: entry.seq + 1, held: true };
  listeners.forEach((l) => l());
}
export function releaseEntry() {
  if (!entry.held) return;
  entry = { kind: 'rise', seq: entry.seq + 1 };
  listeners.forEach((l) => l());
}
export const entryHeld = () => !!entry.held;

let leaving: ReturnType<typeof setTimeout> | undefined;
/**
 * Leaving a page: everything wrapped in <Enter> fades out (and slides away from the direction
 * of travel) and stays hidden, then `then` runs — usually the navigation. Call playEntry once
 * the next page is on screen, not before, or the old page starts animating back in. Leaving
 * again before `then` has run replaces it: only the last tap counts.
 */
export function playExit(kind: EntryKind, then: () => void) {
  entry = { kind, seq: entry.seq + 1, out: true, held: entry.held };
  listeners.forEach((l) => l());
  clearTimeout(leaving);
  leaving = setTimeout(then, reduceMotion ? 60 : EXIT_MS);
}
const EXIT_MS = 170;
/** the last tiles start leaving this much later than the first, and still finish within EXIT_MS */
const EXIT_STAGGER_MS = 30;
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const get = () => entry;

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled?.()
  .then((v) => (reduceMotion = v))
  .catch(() => {});
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => (reduceMotion = v));

const native = Platform.OS !== 'web';

export function Enter({
  index = 0,
  children,
  style,
  pageOnly,
}: {
  index?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** animates with the page only, and stays put when the content slides sideways (the dashboard chips) */
  pageOnly?: boolean;
}) {
  const e = useSyncExternalStore(subscribe, get, get);
  const [v] = useState(() => new Animated.Value(0));
  // the stagger position is read when the animation plays, so moving a tile while editing doesn't replay it
  const order = useRef(index);
  useEffect(() => {
    order.current = index;
  }, [index]);

  useEffect(() => {
    const index = order.current;
    if (e.held) {
      v.setValue(0);
      return;
    }
    if (pageOnly && e.kind !== 'rise') {
      v.setValue(1);
      return;
    }
    if (e.out) {
      const out = Animated.timing(v, {
        toValue: 0,
        duration: reduceMotion ? 60 : EXIT_MS - EXIT_STAGGER_MS - 10,
        delay: reduceMotion ? 0 : Math.min(index * 10, EXIT_STAGGER_MS),
        easing: Easing.in(Easing.quad),
        useNativeDriver: native,
      });
      out.start();
      return () => out.stop();
    }
    v.setValue(0);
    const anim = Animated.timing(v, {
      toValue: 1,
      duration: reduceMotion ? 160 : e.kind === 'rise' ? 420 : 380,
      // stagger tiles one after another, capped so long pages don't drag
      delay: reduceMotion ? 0 : Math.min(index * (e.kind === 'rise' ? 45 : 35), 420),
      easing: Easing.out(Easing.cubic),
      useNativeDriver: native,
    });
    anim.start();
    return () => anim.stop();
  }, [e.seq, e.kind, e.out, e.held, pageOnly, v]);

  // entering: come from the side you're travelling toward; leaving: drift out the other way
  const dx = e.out ? (e.kind === 'from-right' ? -50 : e.kind === 'from-left' ? 50 : 0) : e.kind === 'from-right' ? 70 : e.kind === 'from-left' ? -70 : 0;
  const motion = reduceMotion
    ? []
    : [
        { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [dx, 0] }) },
        { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [e.kind === 'rise' ? (e.out ? -10 : 22) : 0, 0] }) },
        { scale: v.interpolate({ inputRange: [0, 1], outputRange: [e.kind === 'rise' ? 0.96 : 0.98, 1] }) },
      ];
  return <Animated.View style={[style, { opacity: v, transform: motion }]}>{children}</Animated.View>;
}
