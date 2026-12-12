import type { ComponentRef, ReactNode, RefObject } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';

import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { TAB_BAR_HEIGHT } from '@/shell/AppShell';
import { Enter } from './Enter';
import { T } from './controls';

/** Scrolling page with safe-area padding and room for the phone tab bar. */
export function Screen({
  children,
  scrollEnabled = true,
  contentStyle,
  scrollRef,
  onScrollY,
}: {
  children: ReactNode;
  scrollEnabled?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  /** to restore a scroll position */
  scrollRef?: RefObject<ComponentRef<typeof ScrollView> | null>;
  /** reports the scroll position as it changes */
  onScrollY?: (y: number) => void;
}) {
  const { insets, topInset, pad, isPhone } = useLayoutMetrics();
  return (
    // the top inset is a fixed band (status bar / camera cutout); content scrolls beneath it, not under it
    <View style={{ flex: 1, paddingTop: topInset }}>
    <ScrollView
      ref={scrollRef}
      onScroll={onScrollY ? (e) => onScrollY(e.nativeEvent.contentOffset.y) : undefined}
      scrollEventThrottle={onScrollY ? 32 : undefined}
      scrollEnabled={scrollEnabled}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[
        {
          paddingTop: isPhone ? 10 : 24,
          paddingHorizontal: pad,
          paddingBottom: (isPhone ? TAB_BAR_HEIGHT + 30 : 32) + insets.bottom,
        },
        contentStyle,
      ]}>
      {children}
    </ScrollView>
    </View>
  );
}

export function PageTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <Enter index={0} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 }}>
      <View style={{ flex: 1 }}>
        <T v="hero">{title}</T>
        {subtitle ? <T v="caption" style={{ marginTop: 2, fontSize: 13.5 }}>{subtitle}</T> : null}
      </View>
      {right}
    </Enter>
  );
}

export function SectionTitle({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <Enter index={1} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 12 }}>
      <T v="title" style={{ fontSize: 20 }}>{children}</T>
      {right}
    </Enter>
  );
}
