import type { ReactNode } from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';

import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { TAB_BAR_HEIGHT } from '@/shell/AppShell';
import { T } from './controls';

/** Scrolling page with safe-area padding and room for the phone tab bar. */
export function Screen({
  children,
  scrollEnabled = true,
  contentStyle,
}: {
  children: ReactNode;
  scrollEnabled?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const { insets, pad, isPhone } = useLayoutMetrics();
  return (
    <ScrollView
      scrollEnabled={scrollEnabled}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[
        {
          paddingTop: insets.top + (isPhone ? 14 : 24),
          paddingHorizontal: pad,
          paddingBottom: (isPhone ? TAB_BAR_HEIGHT + 30 : 32) + insets.bottom,
        },
        contentStyle,
      ]}>
      {children}
    </ScrollView>
  );
}

export function PageTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 }}>
      <View style={{ flex: 1 }}>
        <T v="hero">{title}</T>
        {subtitle ? <T v="caption" style={{ marginTop: 2, fontSize: 13.5 }}>{subtitle}</T> : null}
      </View>
      {right}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 12 }}>
      <T v="title" style={{ fontSize: 20 }}>{children}</T>
      {right}
    </View>
  );
}
