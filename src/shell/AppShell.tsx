import { Slot, usePathname, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { T, useHaptic } from '@/components/controls';
import { Glass } from '@/components/Glass';
import { Icon, type IconName } from '@/components/Icon';
import { RAIL_WIDTH, useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';

import { playEntry } from '@/components/Enter';
import { useDashboards } from '@/state/dashboards';

import { ConnectionGate } from './ConnectionGate';
import { isTabSwipeBlocked } from './tabSwipe';

export const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: '/', label: 'Home', icon: 'home' },
  { href: '/rooms', label: 'Rooms', icon: 'grid' },
  { href: '/cameras', label: 'Cameras', icon: 'cam' },
  { href: '/calendar', label: 'Calendar', icon: 'calendar' },
  { href: '/security', label: 'Security', icon: 'shield' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
];

export const TAB_BAR_HEIGHT = 68;

export type NavItem = (typeof NAV)[number];

/** All tabs in the user's order, with a hidden flag. Settings is always visible. */
export function orderedTabs(tabOrder: string[], hiddenTabs: string[]) {
  const known = new Map(NAV.map((n) => [n.href, n]));
  const order = [...tabOrder.filter((h) => known.has(h)), ...NAV.map((n) => n.href).filter((h) => !tabOrder.includes(h))];
  return order.map((h) => ({ ...known.get(h)!, hidden: h !== '/settings' && hiddenTabs.includes(h) }));
}

export function useVisibleTabs(): NavItem[] {
  const { settings } = useSettings();
  return orderedTabs(settings.tabOrder, settings.hiddenTabs).filter((t) => !t.hidden);
}

/**
 * Phones: swipe sideways to move between tabs. On Home it first steps through
 * your dashboards (if dashboard swiping is on), then on to the next tab.
 */
function TabSwipe({ tabs, current, onGo, children }: { tabs: NavItem[]; current: number; onGo: (href: string, swiped?: boolean) => void; children: ReactNode }) {
  const { settings } = useSettings();
  const { dashboards, active, setActive } = useDashboards();
  const swipe = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-40, 40],
    failOffsetY: [-16, 16],
    onDeactivate: (e) => {
      if (isTabSwipeBlocked() || Math.abs(e.translationX) < 70) return;
      const dir = e.translationX < 0 ? 1 : -1;
      const kind = dir > 0 ? 'from-right' : 'from-left';
      if (tabs[current]?.href === '/' && settings.swipeDashboards && dashboards.length > 1) {
        const di = dashboards.findIndex((d) => d.id === active.id) + dir;
        if (dashboards[di]) {
          playEntry(kind);
          return setActive(dashboards[di].id);
        }
      }
      const next = tabs[current + dir];
      if (next) {
        playEntry(kind);
        onGo(next.href, true);
      }
    },
  });
  return (
    <GestureDetector gesture={swipe}>
      <View style={{ flex: 1 }}>{children}</View>
    </GestureDetector>
  );
}

/** Phone: floating glass tab bar at the bottom. Tablet / wall: glass side rail. */
export function AppShell() {
  const { rail, insets } = useLayoutMetrics();
  const pathname = usePathname();
  const router = useRouter();
  const haptic = useHaptic();
  const { settings } = useSettings();
  const p = usePalette();
  const big = settings.largeTouchTargets;
  const activeBg = p.scheme === 'light' ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.2)';

  // Settings must stay reachable when Home Assistant isn't; every other page waits for it.
  const page = pathname.startsWith('/settings') ? <Slot /> : <ConnectionGate><Slot /></ConnectionGate>;

  const tabs = useVisibleTabs();
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));
  const current = tabs.findIndex((t) => isActive(t.href));
  const go = (href: string, swiped = false) => {
    if (isActive(href)) return;
    haptic('select');
    if (!swiped) playEntry('rise');
    router.navigate(href as never);
  };

  if (rail) {
    return (
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={{ width: RAIL_WIDTH + insets.left, paddingLeft: insets.left + 12, paddingVertical: 12 + insets.top }}>
          <Glass radius={28} style={styles.rail}>
            {tabs.map((n) => {
              const on = isActive(n.href);
              return (
                <Pressable key={n.href} onPress={() => go(n.href)} accessibilityLabel={n.label} style={[styles.railItem, { height: big ? 76 : 66 }, on && { backgroundColor: activeBg }]}>
                  <Icon name={n.icon} size={big ? 26 : 23} color={on ? p.icon : p.iconDim} />
                  <T v="label" style={{ fontSize: 10.5, opacity: on ? 1 : 0.7 }}>{n.label}</T>
                </Pressable>
              );
            })}
          </Glass>
        </View>
        <View style={{ flex: 1 }}>{page}</View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <TabSwipe tabs={tabs} current={current} onGo={go}>
        {page}
      </TabSwipe>
      <View pointerEvents="box-none" style={[styles.tabWrap, { bottom: Math.max(insets.bottom, 10) }]}>
        <Glass radius={34} style={[styles.tabBar, { height: big ? 78 : TAB_BAR_HEIGHT }]}>
          {tabs.map((n) => {
            const on = isActive(n.href);
            return (
              <Pressable key={n.href} onPress={() => go(n.href)} accessibilityLabel={n.label} style={[styles.tabItem, on && { backgroundColor: activeBg }]}>
                <Icon name={n.icon} size={big ? 26 : 23} color={on ? p.icon : p.iconDim} />
                <T v="label" style={{ fontSize: 10, opacity: on ? 1 : 0.7 }}>{n.label}</T>
              </Pressable>
            );
          })}
        </Glass>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { flex: 1, paddingVertical: 10, paddingHorizontal: 8, gap: 6 },
  railItem: { alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 20 },
  tabWrap: { position: 'absolute', left: 14, right: 14 },
  tabBar: { flexDirection: 'row', alignItems: 'stretch', padding: 6 },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 28 },
});
