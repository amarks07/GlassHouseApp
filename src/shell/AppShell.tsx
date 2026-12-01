import { Slot, usePathname, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';

import { T, useHaptic } from '@/components/controls';
import { Glass } from '@/components/Glass';
import { iconForMdi } from '@/apps/haPanels';
import { Icon, iconNames, type IconName } from '@/components/Icon';
import { RAIL_WIDTH, useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSettings, type Settings } from '@/state/settings';
import { usePalette } from '@/state/theme';

import { playEntry, playExit } from '@/components/Enter';
import { useDashboards } from '@/state/dashboards';

import { ConnectionGate } from './ConnectionGate';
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
      .filter((a) => a.showAsTab && a.manifest.modes.includes('tab'))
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
  const { isPhone } = useLayoutMetrics();
  // phones keep a short tab bar; pinned panels and apps open from the Apps tab there
  return orderedTabs(settings.tabOrder, settings.hiddenTabs, isPhone ? [] : extraTabs(settings)).filter((t) => !t.hidden);
}

/**
 * Phones: swipe sideways to move between tabs. On Home it first steps through
 * your dashboards (if dashboard swiping is on), then on to the next tab.
 */
function TabSwipe({ tabs, current, onGo, children }: { tabs: NavItem[]; current: number; onGo: (href: string, kind?: 'from-right' | 'from-left') => void; children: ReactNode }) {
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
          return playExit(kind, () => {
            playEntry(kind);
            setActive(dashboards[di].id);
          });
        }
      }
      const next = tabs[current + dir];
      if (next) onGo(next.href, kind);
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
  // the most specific tab wins (so /apps/hello lights its own tab, not "Apps")
  const match = tabs
    .filter((t) => (t.href === '/' ? pathname === '/' : pathname === t.href || pathname.startsWith(`${t.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const isActive = (href: string) => match?.href === href;
  const current = tabs.findIndex((t) => t.href === match?.href);
  // the current page animates out, then the next one animates in
  const go = (href: string, kind: 'rise' | 'from-right' | 'from-left' = 'rise') => {
    if (isActive(href)) return;
    haptic('select');
    playExit(kind, () => {
      playEntry(kind);
      router.navigate(href as never);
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
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <TabSwipe tabs={tabs} current={current} onGo={go}>
        {page}
      </TabSwipe>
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
