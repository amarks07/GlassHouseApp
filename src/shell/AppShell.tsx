import { Navigator, Slot, usePathname, useRouter } from 'expo-router';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type ComponentType, type ReactNode } from 'react';
import { Animated, BackHandler, Easing, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';

import { T, useHaptic } from '@/components/controls';
import { Glass } from '@/components/Glass';
import { iconForMdi } from '@/apps/haPanels';
import { Icon, iconNames, type IconName } from '@/components/Icon';
import { RAIL_WIDTH, useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSettings, type Settings } from '@/state/settings';
import { FeedVisible } from '@/widgets/feedVisibility';
import { usePalette } from '@/state/theme';

import { playEntry, playExit, type EntryKind } from '@/components/Enter';

import { CameraLink } from './CameraLink';
import { ConnectionGate, ConnectionScreen } from './ConnectionGate';
import { isTabSwipeBlocked } from './tabSwipe';

export const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: '/', label: 'Home', icon: 'home' },
  { href: '/rooms', label: 'Rooms', icon: 'grid' },
  { href: '/cameras', label: 'Cameras', icon: 'cam' },
  { href: '/calendar', label: 'Calendar', icon: 'calendar' },
  { href: '/security', label: 'Security', icon: 'shield' },
  { href: '/apps', label: 'Apps', icon: 'puzzle' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
];

export const TAB_BAR_HEIGHT = 68;

export type NavItem = { href: string; label: string; icon: IconName; extra?: boolean };

export const panelHref = (urlPath: string) => `/panel/${encodeURIComponent(urlPath)}`;
export const appHref = (id: string) => `/apps/${encodeURIComponent(id)}`;

/** Tabs added by you: pinned Home Assistant panels and external apps (side rail on tablets & wall displays). */
export function extraTabs(s: Pick<Settings, 'pinnedPanels' | 'externalApps'>): NavItem[] {
  return [
    ...s.pinnedPanels.map((p) => ({ href: panelHref(p.urlPath), label: p.title, icon: iconForMdi(p.icon), extra: true })),
    ...s.externalApps
      .filter((a) => a.manifest.modes.includes('tab'))
      .map((a) => ({ href: appHref(a.manifest.id), label: a.manifest.name, icon: (a.manifest.icon && iconNames.includes(a.manifest.icon as IconName) ? a.manifest.icon : 'puzzle') as IconName, extra: true })),
  ];
}

/** All tabs in the user's order, with a hidden flag. Settings is always visible. */
export function orderedTabs(tabOrder: string[], hiddenTabs: string[], extra: NavItem[] = []) {
  const all = [...NAV, ...extra];
  const known = new Map(all.map((n) => [n.href, n]));
  const order = [...tabOrder.filter((h) => known.has(h)), ...all.map((n) => n.href).filter((h) => !tabOrder.includes(h))];
  return order.map((h) => ({ ...known.get(h)!, hidden: h !== '/settings' && hiddenTabs.includes(h) }));
}

export function useVisibleTabs(): NavItem[] {
  const { settings } = useSettings();
  // Settings → Apps & tabs decides what's a tab (per device); the rest open from the Apps tab
  return orderedTabs(settings.tabOrder, settings.hiddenTabs, extraTabs(settings)).filter((t) => !t.hidden);
}

/** the screen for each phone tab, rendered by the pager (loaded lazily to avoid an import cycle) */
function pageFor(href: string): ComponentType | null {
  /* eslint-disable @typescript-eslint/no-require-imports */
  switch (href) {
    case '/':
      return require('@/app/index').default;
    case '/rooms':
      return require('@/app/rooms').default;
    case '/cameras':
      return require('@/app/cameras').default;
    case '/calendar':
      return require('@/app/calendar').default;
    case '/security':
      return require('@/app/security').default;
    case '/apps':
      return require('@/app/apps/index').default;
    case '/settings':
      return require('@/app/settings').default;
    default:
      return null;
  }
  /* eslint-enable @typescript-eslint/no-require-imports */
}

/** One page in the pager; the ones beside the current page are visible while swiping but inert. */
function PagerPage({ here, left, width, children }: { here: boolean; left: number; width: number; children: ReactNode }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  // browsers: `inert` keeps keyboard focus and clicks out of the off-screen pages
  useEffect(() => {
    const el = ref.current as unknown as { inert?: boolean } | null;
    if (Platform.OS === 'web' && el) el.inert = !here;
  }, [here]);
  return (
    <View
      ref={ref}
      pointerEvents={here ? 'auto' : 'none'}
      importantForAccessibility={here ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!here}
      style={{ position: 'absolute', top: 0, bottom: 0, left, width }}>
      {/* pages beside the current one don't play live camera video */}
      <FeedVisible visible={here}>{children}</FeedVisible>
    </View>
  );
}

/**
 * Phones: the tabs are pages side by side. The pages either side of the current one are already
 * rendered, so dragging shows the real next page, and on release it glides the rest of the way
 * and stops exactly where that page lives — the tab then changes underneath with no jump.
 * Past a quarter of the width (or a flick) it moves on, otherwise it springs back. A deadzone keeps
 * scrolling and taps from turning into swipes. Swipes only move between tabs: dashboards on Home
 * change only from their chips.
 */
function TabPager({ tabs, current, onSettle }: { tabs: NavItem[]; current: number; onSettle: (href: string) => void }) {
  const { width: W } = useWindowDimensions();
  const haptic = useHaptic();
  const [pos] = useState(() => new Animated.Value(-current * W));
  const blocked = useRef(false);
  const settlingTo = useRef<number | null>(null);

  // the tab changed some other way (tab bar, a link, rotation): line the pages up again,
  // before they're painted, so the old position never shows
  useLayoutEffect(() => {
    if (settlingTo.current === current) {
      settlingTo.current = null;
      return;
    }
    pos.stopAnimation();
    pos.setValue(-current * W);
  }, [current, W, pos]);

  const swipe = usePanGesture({
    runOnJS: true,
    // deadzone: 28 dp sideways before it's a swipe; 14 dp up or down first and it's a scroll
    activeOffsetX: [-28, 28],
    failOffsetY: [-14, 14],
    onActivate: () => {
      blocked.current = isTabSwipeBlocked();
      pos.stopAnimation();
    },
    onUpdate: (e) => {
      if (blocked.current) return;
      const dir: 1 | -1 = e.translationX < 0 ? 1 : -1;
      const hasPage = !!tabs[current + dir];
      // the first / last page only gives a little, like a rubber band
      const k = hasPage ? 1 : 0.25;
      pos.setValue(-current * W + e.translationX * k);
    },
    onDeactivate: (e) => {
      if (blocked.current) return;
      const dir: 1 | -1 = e.translationX < 0 ? 1 : -1;
      const far = Math.abs(e.translationX) > W * 0.25;
      const flick = Math.abs(e.velocityX) > 650 && Math.abs(e.translationX) > 40;
      const base = -current * W;
      const target = (far || flick) && tabs[current + dir] ? current + dir : current;
      if (target !== current) haptic('select');
      // glide at the finger's speed, a little quicker the further it already is
      const remaining = Math.abs(-target * W - (base + e.translationX));
      const duration = Math.max(140, Math.min(300, (remaining / Math.max(Math.abs(e.velocityX), 900)) * 1000));
      Animated.timing(pos, { toValue: -target * W, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
        if (!finished || target === current) return;
        settlingTo.current = target;
        onSettle(tabs[target].href);
      });
    },
  });

  return (
    <GestureDetector gesture={swipe}>
      <View style={{ flex: 1, overflow: 'hidden' }}>
        <Animated.View style={{ flex: 1, transform: [{ translateX: pos }] }}>
          {tabs.map((t, i) => {
            if (Math.abs(i - current) > 1) return null;
            const Page = pageFor(t.href);
            if (!Page) return null;
            const here = i === current;
            const content = <Page />;
            return (
              <PagerPage key={t.href} here={here} left={i * W} width={W}>
                {t.href === '/settings' ? content : <ConnectionGate>{content}</ConnectionGate>}
              </PagerPage>
            );
          })}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

/**
 * Phones swap the router's page (<Slot />) for the pager on tab pages. The navigator stays mounted
 * around both: when it unmounts, the router forgets where it was and falls back to Home.
 */
export function AppShell() {
  return (
    <Navigator activityDefaultThreshold={1}>
      <Shell />
    </Navigator>
  );
}

/** safety net: if a navigation never lands, the page that faded out comes back after this */
const ARRIVE_TIMEOUT_MS = 2000;

/** Phone: floating glass tab bar at the bottom. Tablet / wall: glass side rail. */
function Shell() {
  const { rail, insets } = useLayoutMetrics();
  const pathname = usePathname();
  const router = useRouter();
  // Android Back on any tab but Home goes to Home; only Back on Home leaves the app.
  // Registered once at start-up, so popups and settings pages (registered later) handle Back first.
  const where = useRef(pathname);
  useEffect(() => {
    where.current = pathname;
  }, [pathname]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (where.current === '/') return false;
      router.navigate('/' as never);
      return true;
    });
    return () => sub.remove();
  }, [router]);
  const haptic = useHaptic();
  const { settings } = useSettings();
  const p = usePalette();
  const big = settings.largeTouchTargets;
  const activeBg = p.scheme === 'light' ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.2)';

  // Settings must stay reachable when Home Assistant isn't; every other page waits for it.
  const page = pathname.startsWith('/settings') ? <Slot /> : <ConnectionGate><Slot /></ConnectionGate>;

  const tabs = useVisibleTabs();
  // the most specific tab wins (so /apps/hello lights its own tab, not "Apps")
  const match = tabs
    .filter((t) => (t.href === '/' ? pathname === '/' : pathname === t.href || pathname.startsWith(`${t.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const isActive = (href: string) => match?.href === href;
  const pagerTabs = tabs.filter((t) => pageFor(t.href));
  // The current page animates out, and the next one animates in once it's on screen. Starting the
  // entry any earlier makes the old page flash back while the next one is still being built.
  const arriving = useRef<EntryKind | null>(null);
  const arrive = () => {
    if (!arriving.current) return;
    const kind = arriving.current;
    arriving.current = null;
    playEntry(kind);
  };
  useLayoutEffect(arrive, [pathname]);
  const go = (href: string) => {
    if (isActive(href)) return;
    haptic('select');
    playExit('rise', () => {
      arriving.current = 'rise';
      // a link or Back already went there while the page was fading out
      if (where.current === href) return arrive();
      router.navigate(href as never);
      setTimeout(arrive, ARRIVE_TIMEOUT_MS);
    });
  };

  const railItem = (n: (typeof tabs)[number]) => {
    const on = isActive(n.href);
    return (
      <Pressable
        key={n.href}
        onPress={() => go(n.href)}
        accessibilityRole="tab"
        accessibilityLabel={n.label}
        accessibilityState={{ selected: on }}
        aria-selected={on}
        style={[styles.railItem, { height: big ? 76 : 66 }, on && { backgroundColor: activeBg }]}>
        <Icon name={n.icon} size={big ? 26 : 23} color={on ? p.icon : p.iconDim} />
        <T v="label" numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontSize: 10.5, opacity: on ? 1 : 0.8, maxWidth: RAIL_WIDTH - 30 }}>{n.label}</T>
      </Pressable>
    );
  };

  if (rail) {
    return (
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={{ width: RAIL_WIDTH + insets.left, paddingLeft: insets.left + 12, paddingVertical: 12 + insets.top }}>
          <Glass radius={28} style={styles.rail}>
            {/* the tabs sit at the top and scroll when many panels and apps are pinned; Settings is pinned to the bottom */}
            <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingTop: 10, paddingBottom: 6, paddingHorizontal: 8 }} accessibilityRole="tablist">
              {tabs.filter((n) => n.href !== '/settings').map(railItem)}
            </ScrollView>
            {tabs.some((n) => n.href === '/settings') && (
              <View accessibilityRole="tablist" style={{ paddingHorizontal: 8, paddingBottom: 10, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border }}>
                {railItem(tabs.find((n) => n.href === '/settings')!)}
              </View>
            )}
          </Glass>
        </View>
        <View style={{ flex: 1 }}>{page}</View>
        <ConnectionScreen hidden={pathname.startsWith('/settings')} />
        <CameraLink />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {/* on a tab page: the swipeable pager; on anything deeper (an app, a panel): just the page */}
      {match && pathname === match.href && pageFor(match.href) ? (
        // swiping moves between Haus Marks's own pages; pinned panels and apps open from their tab
        <TabPager tabs={pagerTabs} current={pagerTabs.findIndex((t) => t.href === match.href)} onSettle={(href) => router.navigate(href as never)} />
      ) : (
        page
      )}
      <View pointerEvents="box-none" style={[styles.tabWrap, { bottom: Math.max(insets.bottom, 10) }]}>
        <Glass radius={34} style={{ height: big ? 78 : TAB_BAR_HEIGHT }}>
          <View accessibilityRole="tablist" style={[styles.tabBar, { flex: 1 }]}>
          {tabs.map((n) => {
            const on = isActive(n.href);
            return (
              <Pressable
                key={n.href}
                onPress={() => go(n.href)}
                accessibilityRole="tab"
                accessibilityLabel={n.label}
                accessibilityState={{ selected: on }}
                aria-selected={on}
                style={[styles.tabItem, on && { backgroundColor: activeBg }]}>
                <Icon name={n.icon} size={big ? 26 : 23} color={on ? p.icon : p.iconDim} />
                <T v="label" numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontSize: 10, opacity: on ? 1 : 0.8 }}>{n.label}</T>
              </Pressable>
            );
          })}
          </View>
        </Glass>
      </View>
      <ConnectionScreen hidden={pathname.startsWith('/settings')} />
        <CameraLink />
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { flex: 1 },
  railItem: { alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 20 },
  tabWrap: { position: 'absolute', left: 14, right: 14 },
  tabBar: { flexDirection: 'row', alignItems: 'stretch', padding: 6 },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 28 },
});
