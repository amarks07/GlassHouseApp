import { Slot, usePathname, useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { T, useHaptic } from '@/components/controls';
import { Glass } from '@/components/Glass';
import { Icon, type IconName } from '@/components/Icon';
import { RAIL_WIDTH, useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSettings } from '@/state/settings';

export const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: '/', label: 'Home', icon: 'home' },
  { href: '/rooms', label: 'Rooms', icon: 'grid' },
  { href: '/cameras', label: 'Cameras', icon: 'cam' },
  { href: '/security', label: 'Security', icon: 'shield' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
];

export const TAB_BAR_HEIGHT = 68;

/** Phone: floating glass tab bar at the bottom. Tablet / wall: glass side rail. */
export function AppShell() {
  const { rail, insets } = useLayoutMetrics();
  const pathname = usePathname();
  const router = useRouter();
  const haptic = useHaptic();
  const { settings } = useSettings();
  const big = settings.largeTouchTargets;

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));
  const go = (href: string) => {
    if (isActive(href)) return;
    haptic('select');
    router.navigate(href as never);
  };

  if (rail) {
    return (
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={{ width: RAIL_WIDTH + insets.left, paddingLeft: insets.left + 12, paddingVertical: 12 + insets.top }}>
          <Glass radius={28} style={styles.rail}>
            {NAV.map((n) => {
              const on = isActive(n.href);
              return (
                <Pressable key={n.href} onPress={() => go(n.href)} accessibilityLabel={n.label} style={[styles.railItem, { height: big ? 76 : 66 }, on && styles.itemOn]}>
                  <Icon name={n.icon} size={big ? 26 : 23} color={on ? '#fff' : 'rgba(255,255,255,0.7)'} />
                  <T v="label" style={{ fontSize: 10.5, opacity: on ? 1 : 0.7 }}>{n.label}</T>
                </Pressable>
              );
            })}
          </Glass>
        </View>
        <View style={{ flex: 1 }}>
          <Slot />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Slot />
      <View pointerEvents="box-none" style={[styles.tabWrap, { bottom: Math.max(insets.bottom, 10) }]}>
        <Glass radius={34} style={[styles.tabBar, { height: big ? 78 : TAB_BAR_HEIGHT }]}>
          {NAV.map((n) => {
            const on = isActive(n.href);
            return (
              <Pressable key={n.href} onPress={() => go(n.href)} accessibilityLabel={n.label} style={[styles.tabItem, on && styles.itemOn]}>
                <Icon name={n.icon} size={big ? 26 : 23} color={on ? '#fff' : 'rgba(255,255,255,0.7)'} />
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
  itemOn: { backgroundColor: 'rgba(255,255,255,0.2)' },
  tabWrap: { position: 'absolute', left: 14, right: 14 },
  tabBar: { flexDirection: 'row', alignItems: 'stretch', padding: 6 },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 28 },
});
