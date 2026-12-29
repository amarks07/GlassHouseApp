import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';

import { Button, Chip, IconButton, T } from '@/components/controls';
import { Enter, playEntry, playExit } from '@/components/Enter';
import { Presence } from '@/components/Presence';
import { Glass } from '@/components/Glass';
import { domainOf } from '@/ha/format';
import { useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { NotificationBell } from '@/alerts/NotificationBell';
import { DashboardGrid } from '@/grid/DashboardGrid';
import { rows } from '@/layout/engine';
import { defaultOrder, organizeLayout, reorder } from '@/layout/organize';
import { layoutFor , useDashboards } from '@/state/dashboards';
import { breakpointLabel, useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSheets } from '@/sheets/context';
import { TAB_BAR_HEIGHT } from '@/shell/AppShell';
import { setTabSwipeBlocked } from '@/shell/tabSwipe';
import { PersonMenu, PersonSwitcherButton, useHubPerson } from '@/people/PersonSwitcher';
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

const noDashboards: never[] = [];

export default function HomeScreen() {
  const { bp, cols, cell, rowH, gap, pad, insets, topInset, isPhone } = useLayoutMetrics();
  const { dashboards, active, setActive } = useDashboards();
  const { status } = useHass();
  const sheets = useSheets();
  const summary = useSummary();
  const [editing, setEditing] = useState(false);
  // the home hub: who's using it, top right
  const { raw } = useSettings();
  const hub = raw.homeHub && status !== 'demo';
  const { current: hubPerson } = useHubPerson();
  const [personMenu, setPersonMenu] = useState(false);
  const closePersonMenu = useCallback(() => setPersonMenu(false), []);
  const [interacting, setInteracting] = useState(false);
  const { updateWidget, setLayout } = useDashboards();
  // "Organize it for me": a proposed layout plus the widgets marked high priority
  const [organized, setOrganized] = useState<{ priority: Set<string>; order: string[]; sizes: Record<string, { w: number; h: number }> } | null>(null);
  // the screen height in grid rows, so the organized block can fill it evenly and sit in the middle
  const { height: screenH } = useWindowDimensions();
  const pitchY = rowH + gap;
  const chromeH = topInset + (isPhone ? 170 : 130) + (isPhone ? TAB_BAR_HEIGHT + 40 : 32) + insets.bottom;
  const availableH = Math.max(pitchY * 2, screenH - chromeH);
  const availableRows = Math.max(2, Math.floor((availableH + gap) / pitchY));
  const organizeItems = useMemo(
    () =>
      organized
        ? organizeLayout(
            Object.values(active.widgets).map((w) => ({ id: w.id, type: w.type, priority: organized.priority.has(w.id), size: organized.sizes[w.id] })),
            cols,
            { order: organized.order, availableRows },
          )
        : null,
    [organized, active.widgets, cols, availableRows],
  );
  const startOrganize = () => {
    playEntry('rise');
    const widgets = Object.values(active.widgets).map((w) => ({ id: w.id, type: w.type, priority: !!w.priority }));
    setOrganized({ priority: new Set(widgets.filter((w) => w.priority).map((w) => w.id)), order: defaultOrder(widgets), sizes: {} });
  };
  const togglePriority = (id: string) =>
    setOrganized((o) => {
      if (!o) return o;
      const priority = new Set(o.priority);
      const on = !priority.has(id);
      if (on) priority.add(id);
      else priority.delete(id);
      // a widget that becomes high priority moves up front, and takes the preset size again
      const { [id]: _drop, ...sizes } = o.sizes;
      void _drop;
      return { priority, order: on ? [id, ...o.order.filter((x) => x !== id)] : o.order, sizes };
    });
  // organized layouts sit in the middle of the screen vertically as well
  const centerVertically = !!organizeItems || (!!active.centered?.[bp] && !editing);
  const gridRows = useMemo(() => rows(organizeItems ?? layoutFor(active, bp, cols)), [organizeItems, active, bp, cols]);
  const centerOffset = centerVertically ? Math.max(0, (availableH - (gridRows * pitchY - gap)) / 2) : 0;
  const resizeOrganized = (id: string, w: number, h: number) => setOrganized((o) => (o ? { ...o, sizes: { ...o.sizes, [id]: { w, h } } } : o));
  const reorderOrganized = (id: string, targetId: string) => setOrganized((o) => (o ? { ...o, order: reorder(o.order, id, targetId) } : o));
  const saveOrganized = () => {
    if (!organized || !organizeItems) return;
    for (const w of Object.values(active.widgets)) {
      const want = organized.priority.has(w.id);
      if (!!w.priority !== want) updateWidget(w.id, { priority: want || undefined });
    }
    setLayout(bp, organizeItems, { centered: true });
    setOrganized(null);
    setEditing(false);
  };
  useEffect(() => {
    setTabSwipeBlocked(editing);
    return () => setTabSwipeBlocked(false);
  }, [editing]);

  // dashboards change only from their chips (no swiping between them)
  const index = dashboards.findIndex((d) => d.id === active.id);

  const goDashboard = (id: string) => {
    const k = dashboards.findIndex((d) => d.id === id) > index ? 'from-right' : 'from-left';
    playExit(k, () => {
      playEntry(k);
      setActive(id);
    });
  };
  const header = organized ? (
    <Glass radius={24} style={{ padding: 14, paddingLeft: 20, marginBottom: 20 }}>
      <View style={{ flexDirection: isPhone ? 'column' : 'row', alignItems: isPhone ? 'stretch' : 'center', gap: 12 }}>
        <View style={{ flex: isPhone ? undefined : 1 }} accessibilityLiveRegion="polite">
          <T v="heading">Suggested layout · {breakpointLabel[bp]}</T>
          <T v="caption">
            Tap a widget to make it high priority (bigger, up front); tap again to undo. Hold and drag to change the order, or drag the corner handle to resize.
            {organized.priority.size ? ` ${organized.priority.size} high priority.` : ''}
          </T>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Cancel" onPress={() => setOrganized(null)} style={isPhone ? { flex: 1 } : undefined} />
          <Button label="Save" kind="primary" icon="check" onPress={saveOrganized} style={isPhone ? { flex: 1 } : undefined} />
        </View>
      </View>
    </Glass>
  ) : editing ? (
    <Glass radius={24} style={{ padding: 14, paddingLeft: 20, marginBottom: 20 }}>
      <View style={{ flexDirection: isPhone ? 'column' : 'row', alignItems: isPhone ? 'stretch' : 'center', gap: 12 }}>
        <View style={{ flex: isPhone ? undefined : 1 }}>
          <T v="heading">Editing layout · {breakpointLabel[bp]}</T>
          <T v="caption">Hold and drag to move · drag the corner to resize · tap a tile for its settings</T>
        </View>
        {isPhone && <Button label="Organize it for me" icon="wand" onPress={startOrganize} />}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Add widget" icon="plus" onPress={() => sheets.open({ kind: 'addWidget' })} style={isPhone ? { flex: 1 } : undefined} />
          {!isPhone && <Button label="Organize it for me" icon="wand" onPress={startOrganize} />}
          <Button label="Done" kind="primary" onPress={() => setEditing(false)} style={isPhone ? { flex: 1 } : undefined} />
        </View>
      </View>
    </Glass>
  ) : (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 }}>
      <View style={{ flex: 1 }}>
        <T v="hero" numberOfLines={1}>{isPhone ? active.name : hub && hubPerson ? `${greeting()}, ${hubPerson.name.split(' ')[0]}` : `${greeting()}`}</T>
        <T v="caption" numberOfLines={1} style={{ marginTop: 2, fontSize: 13.5 }}>
          {status === 'demo' ? `Demo mode · ${summary}` : status === 'connecting' ? `Reconnecting… · ${summary}` : status === 'error' ? `Offline · ${summary}` : summary}
        </T>
      </View>
      {!isPhone && dashboards.length > 1 && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Presence items={dashboards} keyOf={(d) => d.id}>
            {(d, i) => <Chip index={i + 1} label={d.name} active={d.id === active.id} onPress={() => goDashboard(d.id)} />}
          </Presence>
        </View>
      )}
      <NotificationBell />
      <IconButton icon="pencil" onPress={() => setEditing(true)} accessibilityLabel="Edit layout" />
      {hub && <PersonSwitcherButton open={personMenu} onPress={() => setPersonMenu(!personMenu)} />}
    </View>
  );

  return (
    <>
      <View style={{ flex: 1, paddingTop: topInset }}>
      <ScrollView
        scrollEnabled={!interacting}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: isPhone ? 10 : 24,
          paddingHorizontal: pad,
          paddingBottom: (isPhone ? TAB_BAR_HEIGHT + 30 : 32) + insets.bottom,
        }}>
        <Enter index={0}>{header}</Enter>
        {isPhone && dashboards.length > 1 && (
          // stays mounted so the chips can animate out when editing starts, and back in after
          <Enter index={1} pageOnly>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: editing ? 0 : 16 }}>
            <Presence items={editing ? noDashboards : dashboards} keyOf={(d) => d.id}>
              {(d, i) => <Chip index={i + 1} label={d.name} active={d.id === active.id} onPress={() => goDashboard(d.id)} />}
            </Presence>
          </ScrollView>
          </Enter>
        )}
        {Object.keys(active.widgets).length === 0 && !editing ? (
          <Enter index={1}>
          <Glass radius={24} style={{ padding: 24, alignItems: 'center', gap: 10 }}>
            <T v="heading">This dashboard is empty</T>
            <T v="caption">Tap the pencil, or press and hold here, to add widgets.</T>
            <Button label="Add widget" icon="plus" kind="primary" onPress={() => (setEditing(true), sheets.open({ kind: 'addWidget' }))} />
          </Glass>
          </Enter>
        ) : (
          <View style={{ paddingTop: centerOffset }}>
          <DashboardGrid
            bp={bp}
            cols={cols}
            cell={cell}
            rowH={rowH}
            gap={gap}
            editing={editing}
            onEnterEdit={() => setEditing(true)}
            onInteracting={setInteracting}
            organize={organizeItems && organized ? { items: organizeItems, priority: organized.priority, onToggle: togglePriority, onReorder: reorderOrganized, onResize: resizeOrganized } : undefined}
          />
          </View>
        )}
      </ScrollView>
      </View>
      {hub && personMenu && <PersonMenu top={topInset + (isPhone ? 10 : 24) + 56} right={pad} onClose={closePersonMenu} />}
    </>
  );
}
