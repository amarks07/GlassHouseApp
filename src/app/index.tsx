import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';

import { Button, Chip, IconButton, T } from '@/components/controls';
import { playEntry } from '@/components/Enter';
import { Glass } from '@/components/Glass';
import { domainOf } from '@/ha/format';
import { useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { NotificationBell } from '@/alerts/NotificationBell';
import { DashboardGrid } from '@/grid/DashboardGrid';
import { breakpointLabel, useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSheets } from '@/sheets/context';
import { TAB_BAR_HEIGHT } from '@/shell/AppShell';
import { setTabSwipeBlocked } from '@/shell/tabSwipe';
import { useDashboards } from '@/state/dashboards';
import { useSettings } from '@/state/settings';

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function useSummary() {
  const entities = useAllEntities();
  return useMemo(() => {
    const all = Object.values(entities);
    const lights = all.filter((e) => domainOf(e.entity_id) === 'light' && !Array.isArray(e.attributes.entity_id));
    const lightsOn = lights.filter((e) => e.state === 'on').length;
    const locks = all.filter((e) => domainOf(e.entity_id) === 'lock');
    const unlocked = locks.filter((e) => e.state !== 'locked').length;
    const weather = all.find((e) => domainOf(e.entity_id) === 'weather');
    const parts = [
      `${lightsOn} light${lightsOn === 1 ? '' : 's'} on`,
      locks.length ? (unlocked ? `${unlocked} unlocked` : 'All doors locked') : null,
      weather?.attributes.temperature !== undefined ? `${Math.round(Number(weather.attributes.temperature))}° outside` : null,
    ];
    return parts.filter(Boolean).join(' · ');
  }, [entities]);
}

export default function HomeScreen() {
  const { bp, cols, cell, rowH, gap, pad, insets, topInset, isPhone } = useLayoutMetrics();
  const { dashboards, active, setActive } = useDashboards();
  const { settings } = useSettings();
  const { status } = useHass();
  const sheets = useSheets();
  const summary = useSummary();
  const [editing, setEditing] = useState(false);
  const [interacting, setInteracting] = useState(false);
  useEffect(() => {
    setTabSwipeBlocked(editing);
    return () => setTabSwipeBlocked(false);
  }, [editing]);

  // Swipe left/right to switch dashboards.
  const index = dashboards.findIndex((d) => d.id === active.id);
  const swipe = usePanGesture({
    runOnJS: true,
    enabled: !isPhone && settings.swipeDashboards && !editing && dashboards.length > 1,
    activeOffsetX: [-40, 40],
    failOffsetY: [-14, 14],
    onDeactivate: (e) => {
      if (Math.abs(e.translationX) < 80) return;
      const next = e.translationX < 0 ? index + 1 : index - 1;
      if (dashboards[next]) {
        playEntry(e.translationX < 0 ? 'from-right' : 'from-left');
        setActive(dashboards[next].id);
      }
    },
  });

  const header = editing ? (
    <Glass radius={24} style={{ padding: 14, paddingLeft: 20, marginBottom: 20 }}>
      <View style={{ flexDirection: isPhone ? 'column' : 'row', alignItems: isPhone ? 'stretch' : 'center', gap: 12 }}>
        <View style={{ flex: isPhone ? undefined : 1 }}>
          <T v="heading">Editing layout · {breakpointLabel[bp]}</T>
          <T v="caption">Hold and drag to move · drag the corner to resize · tap a tile for its settings</T>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Add widget" icon="plus" onPress={() => sheets.open({ kind: 'addWidget' })} style={isPhone ? { flex: 1 } : undefined} />
          <Button label="Done" kind="primary" onPress={() => setEditing(false)} style={isPhone ? { flex: 1 } : undefined} />
        </View>
      </View>
    </Glass>
  ) : (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 }}>
      <View style={{ flex: 1 }}>
        <T v="hero" numberOfLines={1}>{isPhone ? active.name : `${greeting()}`}</T>
        <T v="caption" numberOfLines={1} style={{ marginTop: 2, fontSize: 13.5 }}>
          {status === 'demo' ? `Demo mode · ${summary}` : status === 'connecting' ? `Reconnecting… · ${summary}` : status === 'error' ? `Offline · ${summary}` : summary}
        </T>
      </View>
      {!isPhone && dashboards.length > 1 && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {dashboards.map((d) => (
            <Chip key={d.id} label={d.name} active={d.id === active.id} onPress={() => (playEntry(dashboards.indexOf(d) > index ? 'from-right' : 'from-left'), setActive(d.id))} />
          ))}
        </View>
      )}
      <NotificationBell />
      <IconButton icon="pencil" onPress={() => setEditing(true)} accessibilityLabel="Edit layout" />
    </View>
  );

  return (
    <GestureDetector gesture={swipe}>
      <View style={{ flex: 1, paddingTop: topInset }}>
      <ScrollView
        scrollEnabled={!interacting}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: isPhone ? 10 : 24,
          paddingHorizontal: pad,
          paddingBottom: (isPhone ? TAB_BAR_HEIGHT + 30 : 32) + insets.bottom,
        }}>
        {header}
        {isPhone && dashboards.length > 1 && !editing && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 16 }}>
            {dashboards.map((d) => (
              <Chip key={d.id} label={d.name} active={d.id === active.id} onPress={() => (playEntry(dashboards.indexOf(d) > index ? 'from-right' : 'from-left'), setActive(d.id))} />
            ))}
          </ScrollView>
        )}
        {Object.keys(active.widgets).length === 0 && !editing ? (
          <Glass radius={24} style={{ padding: 24, alignItems: 'center', gap: 10 }}>
            <T v="heading">This dashboard is empty</T>
            <T v="caption">Tap the pencil, or press and hold here, to add widgets.</T>
            <Button label="Add widget" icon="plus" kind="primary" onPress={() => (setEditing(true), sheets.open({ kind: 'addWidget' }))} />
          </Glass>
        ) : (
          <DashboardGrid
            bp={bp}
            cols={cols}
            cell={cell}
            rowH={rowH}
            gap={gap}
            editing={editing}
            onEnterEdit={() => setEditing(true)}
            onInteracting={setInteracting}
          />
        )}
      </ScrollView>
      </View>
    </GestureDetector>
  );
}
