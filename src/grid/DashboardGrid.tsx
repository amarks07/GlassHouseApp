import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { T, useHaptic } from '@/components/controls';
import { useConfirm } from '@/components/Confirm';
import { Enter } from '@/components/Enter';
import { Icon } from '@/components/Icon';
import { compact, moveItem, pointToCell, resizeItem, rows, type Breakpoint, type GridItem, DEFAULT_COLUMNS, maxTileRows, PHONE_COLUMNS } from '@/layout/engine';
import { layoutFor, useDashboards, type WidgetConfig } from '@/state/dashboards';
import { useSettings } from '@/state/settings';
import { useSheets } from '@/sheets/context';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { WIDGETS } from '@/widgets/registry';

interface Props {
  bp: Breakpoint;
  cols: number;
  cell: number;
  rowH: number;
  gap: number;
  editing: boolean;
  onEnterEdit: () => void;
  /** lock the parent ScrollView while a tile is being dragged */
  onInteracting: (active: boolean) => void;
  /** "Organize it for me" preview: show this layout; tapping a tile toggles high priority */
  organize?: {
    items: GridItem[];
    priority: Set<string>;
    onToggle: (id: string) => void;
    onReorder: (id: string, targetId: string) => void;
    /** resizing a tile in the preview gives it that size; the layout re-flows around it */
    onResize: (id: string, w: number, h: number) => void;
  };
}

/**
 * The dashboard grid. Tiles are absolutely positioned on a cols × ∞ grid.
 * Edit mode: drag a tile to move it (others reflow live), drag its corner to
 * resize, tap − to remove, tap the tile for its settings.
 */
export function DashboardGrid({ bp, cols, cell, rowH, gap, editing: editMode, onEnterEdit, onInteracting, organize }: Props) {
  // while previewing an organized layout tiles toggle priority, drag to reorder and resize
  const editing = editMode && !organize;
  const { active, setLayout, removeWidget } = useDashboards();
  const confirm = useConfirm();
  const { settings } = useSettings();
  const sheets = useSheets();
  const haptic = useHaptic();
  const p = usePalette();
  const stored = useMemo(() => layoutFor(active, bp, cols), [active, bp, cols]);
  const [preview, setPreview] = useState<GridItem[] | null>(null);
  const previewRef = useRef<GridItem[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const items = organize?.items ?? preview ?? stored;
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  // reading order (top-to-bottom, left-to-right) for the staggered entry animation
  const order = useMemo(() => new Map([...items].sort((a, b) => a.y - b.y || a.x - b.x).map((i, n) => [i.id, n])), [items]);
  const pitchY = rowH + gap;
  const totalRows = rows(items) + (editing ? 2 : 0);
  const height = Math.max(0, totalRows * pitchY - gap);
  // cells covered by a tile (the rest are tappable "add here" spots in edit mode)
  const occupied = useMemo(() => {
    const set = new Set<number>();
    for (const it of items) for (let yy = it.y; yy < it.y + it.h; yy++) for (let xx = it.x; xx < it.x + it.w; xx++) set.add(yy * cols + xx);
    return set;
  }, [items, cols]);

  const update = useCallback((next: GridItem[]) => {
    previewRef.current = next;
    setPreview(next);
  }, []);

  const lastTarget = useRef<string | null>(null);
  const begin = useCallback(
    (id: string) => {
      haptic('medium');
      setActiveId(id);
      previewRef.current = organize ? null : stored;
      lastTarget.current = null;
      onInteracting(true);
    },
    [haptic, stored, onInteracting, organize],
  );

  const moveTo = useCallback(
    (id: string, x: number, y: number) => {
      if (organize) {
        // preview: drop onto another tile's spot to take its place; the layout re-flows live
        // aim with the dragged tile's centre, not its corner
        const me = organize.items.find((i) => i.id === id);
        const cx = x + Math.floor((me?.w ?? 1) / 2);
        const cy = y + Math.floor((me?.h ?? 1) / 2);
        const target = organize.items.find((i) => i.id !== id && cx >= i.x && cx < i.x + i.w && cy >= i.y && cy < i.y + i.h);
        if (target && target.id !== lastTarget.current) {
          lastTarget.current = target.id;
          haptic('select');
          organize.onReorder(id, target.id);
        }
        return;
      }
      const cur = previewRef.current ?? stored;
      const it = cur.find((i) => i.id === id);
      if (!it || (it.x === x && it.y === y)) return;
      haptic('select');
      update(moveItem(cur, id, x, y, cols));
    },
    [stored, cols, update, haptic, organize],
  );

  const resizeTo = useCallback(
    (id: string, w: number, h: number) => {
      if (organize) {
        const it = organize.items.find((i) => i.id === id);
        if (!it || (it.w === w && it.h === h)) return;
        haptic('select');
        organize.onResize(id, w, h);
        return;
      }
      const cur = previewRef.current ?? stored;
      const it = cur.find((i) => i.id === id);
      if (!it || (it.w === w && it.h === h)) return;
      haptic('select');
      update(resizeItem(cur, id, w, h, cols));
    },
    [stored, cols, update, haptic, organize],
  );

  const end = useCallback(() => {
    if (previewRef.current && !organize) setLayout(bp, compact(previewRef.current, cols));
    previewRef.current = null;
    setPreview(null);
    setActiveId(null);
    onInteracting(false);
  }, [bp, cols, setLayout, onInteracting, organize]);

  return (
    <View style={{ height }}>
      {/* press-and-hold on empty space enters edit mode */}
      <Pressable
        style={StyleSheet.absoluteFill}
        delayLongPress={550}
        onLongPress={settings.longPressToEdit && !editing ? () => (haptic('medium'), onEnterEdit()) : undefined}
      />
      {editing &&
        Array.from({ length: totalRows * cols }).map((_, i) => {
          const x = i % cols;
          const y = Math.floor(i / cols);
          const style = [styles.cell, { borderColor: p.dashed, width: cell, height: rowH, left: x * (cell + gap), top: y * pitchY }];
          // empty outlined spots are buttons: tap one to add a widget right there
          if (occupied.has(i)) return <View key={`cell-${i}`} pointerEvents="none" style={style} />;
          return (
            <Pressable
              key={`cell-${i}`}
              onPress={() => sheets.open({ kind: 'addWidget', at: { bp, x, y } })}
              accessibilityRole="button"
              accessibilityLabel={`Add a widget here, row ${y + 1}, column ${x + 1}`}
              style={({ pressed }) => [style, pressed && { backgroundColor: p.surface }]}>
              {({ pressed }) =>
                pressed ? (
                  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="plus" size={20} color={p.iconDim} />
                  </View>
                ) : null
              }
            </Pressable>
          );
        })}
      {/* Render in a stable order: re-ordering views mid-drag would cancel the gesture. */}
      {Object.keys(active.widgets).map((id) => {
        const item = byId.get(id);
        const config = active.widgets[id];
        if (!item || !config) return null;
        return (
          <GridTile
            key={item.id}
            item={item}
            order={order.get(item.id) ?? 0}
            config={config}
            cell={cell}
            rowH={rowH}
            gap={gap}
            cols={cols}
            editing={editing}
            isActive={activeId === item.id}
            organizing={!!organize}
            isPriority={!!organize?.priority.has(item.id)}
            onTogglePriority={organize?.onToggle}
            onBegin={begin}
            onMove={moveTo}
            onResize={resizeTo}
            onEnd={end}
            onRemove={async () => {
              haptic('medium');
              if (await confirm({ title: 'Remove this widget?', message: 'It\'s removed from this dashboard on every screen size.', confirmLabel: 'Remove widget' })) removeWidget(item.id);
            }}
            onSettings={() => sheets.open({ kind: 'tileSettings', widgetId: item.id })}
          />
        );
      })}
    </View>
  );
}

interface TileProps {
  item: GridItem;
  order: number;
  config: WidgetConfig;
  cell: number;
  rowH: number;
  gap: number;
  cols: number;
  editing: boolean;
  isActive: boolean;
  onBegin: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void;
  onResize: (id: string, w: number, h: number) => void;
  onEnd: () => void;
  onRemove: () => void;
  onSettings: () => void;
  organizing: boolean;
  isPriority: boolean;
  onTogglePriority?: (id: string) => void;
}

const GridTile = memo(function GridTile({
  item,
  order,
  config,
  cell,
  rowH,
  gap,
  cols,
  editing,
  isActive,
  onBegin,
  onMove,
  onResize,
  onEnd,
  onRemove,
  onSettings,
  organizing,
  isPriority,
  onTogglePriority,
}: TileProps) {
  const px = cell + gap;
  const py = rowH + gap;
  const [pos] = useState(() => new Animated.ValueXY({ x: item.x * px, y: item.y * py }));
  const [scale] = useState(() => new Animated.Value(1));
  const dragging = useRef(false);
  const resizing = useRef(false);
  /** a drag/resize just ended — swallow the tap that the release would otherwise fire */
  const justMoved = useRef(false);
  const start = useRef({ x: 0, y: 0, w: 1, h: 1 });

  // animate to the new slot whenever the layout changes (unless we're holding it)
  useEffect(() => {
    if (dragging.current) return;
    Animated.spring(pos, { toValue: { x: item.x * px, y: item.y * py }, useNativeDriver: Platform.OS !== 'web', bounciness: 4, speed: 18 }).start();
  }, [item.x, item.y, px, py, pos, isActive]);

  useEffect(() => {
    Animated.spring(scale, { toValue: isActive ? 1.04 : 1, useNativeDriver: Platform.OS !== 'web', speed: 20 }).start();
  }, [isActive, scale]);

  const tileHaptic = useHaptic();
  const pressStart = useRef({ x: 0, y: 0 });
  const drag = usePanGesture({
    runOnJS: true,
    enabled: editing || organizing,
    // press and hold to pick a tile up; a quick swipe fails this gesture so the page scrolls
    activateAfterLongPress: 300,
    onActivate: () => {
      if (resizing.current) return;
      tileHaptic('medium');
      dragging.current = true;
      justMoved.current = true;
      start.current = { x: item.x, y: item.y, w: item.w, h: item.h };
      onBegin(item.id);
    },
    onUpdate: (e) => {
      if (!dragging.current) return;
      const nx = start.current.x * px + e.translationX;
      const ny = start.current.y * py + e.translationY;
      pos.setValue({ x: nx, y: ny });
      const c = pointToCell(nx, ny, px, py);
      onMove(item.id, Math.min(c.x, cols - item.w), c.y);
    },
    onFinalize: () => {
      if (!dragging.current) return;
      dragging.current = false;
      setTimeout(() => (justMoved.current = false), 350);
      onEnd();
    },
  });

  const resize = usePanGesture({
    runOnJS: true,
    enabled: editing || organizing,
    minDistance: 2,
    onBegin: () => {
      resizing.current = true;
    },
    onActivate: () => {
      start.current = { x: item.x, y: item.y, w: item.w, h: item.h };
      onBegin(item.id);
    },
    onUpdate: (e) => {
      // in the organize preview the block re-centres as it grows, so only the grid width limits it
      const maxW = organizing ? cols : cols - start.current.x;
      const w = Math.max(1, Math.min(maxW, Math.round((start.current.w * px + e.translationX) / px)));
      const h = Math.max(1, Math.min(maxTileRows(cols), Math.round((start.current.h * py + e.translationY) / py)));
      onResize(item.id, w, h);
    },
    onFinalize: () => {
      const was = resizing.current;
      resizing.current = false;
      if (was) {
        justMoved.current = true;
        setTimeout(() => (justMoved.current = false), 350);
        onEnd();
      }
    },
  });

  const p = usePalette();
  const handleColor = p.scheme === 'light' ? '#1c1c1e' : '#fff';
  const Widget = WIDGETS[config.type]?.component;
  // widgets pick their internal layout from their footprint in standard 8-column units,
  // so a tile looks the same at 16 columns (4×4 cells) as at 8 (2×2) — phones keep raw cells
  const f = cols === PHONE_COLUMNS ? 1 : DEFAULT_COLUMNS / cols;
  const normW = Math.max(1, Math.round(item.w * f));
  const normH = Math.max(1, Math.round(item.h * f));
  const width = item.w * px - gap;
  const height = item.h * py - gap;

  return (
    <Animated.View
      style={[
        styles.tile,
        { width, height, zIndex: isActive ? 10 : 1, transform: [{ translateX: pos.x }, { translateY: pos.y }, { scale }] },
        isActive && styles.lifted,
      ]}>
      <Enter index={order} style={StyleSheet.absoluteFill}>
        {Widget ? (
          <Widget config={config} w={normW} h={normH} width={width} height={height} editing={editing} />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.missing]}>
            <T v="caption">Unknown widget</T>
          </View>
        )}
      </Enter>
      {organizing && (
        <GestureDetector gesture={drag}>
          <Pressable
            onPressIn={(e) => (pressStart.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })}
            onPress={(e) => {
              const moved = Math.hypot(e.nativeEvent.pageX - pressStart.current.x, e.nativeEvent.pageY - pressStart.current.y);
              if (!justMoved.current && moved < 10) onTogglePriority?.(item.id);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${config.title ?? WIDGETS[config.type]?.label ?? 'Widget'}${isPriority ? ', high priority' : ''}`}
            accessibilityHint={isPriority ? 'Double tap to make it normal size. Hold and drag to move it.' : 'Double tap to make it high priority and bigger. Hold and drag to move it.'}
            accessibilityState={{ selected: isPriority }}
            accessibilityActions={[
              { name: 'bigger', label: 'Make bigger' },
              { name: 'smaller', label: 'Make smaller' },
            ]}
            onAccessibilityAction={(e) => {
              const d = e.nativeEvent.actionName === 'bigger' ? 1 : -1;
              onResize(item.id, Math.max(1, Math.min(cols, item.w + d)), Math.max(1, Math.min(maxTileRows(cols), item.h + d)));
            }}
            style={[StyleSheet.absoluteFill, styles.organizeOverlay, isPriority && { borderColor: colors.blue, borderWidth: 3 }]}>
            {isPriority ? (
              <View style={[styles.priorityPill, { backgroundColor: colors.blueStrong }]}>
                <Icon name="star" size={14} color="#fff" />
                <T v="label" media style={{ fontSize: 12 }}>High priority</T>
              </View>
            ) : (
              <View style={styles.starDot}>
                <Icon name="star" size={15} color="#fff" />
              </View>
            )}
          </Pressable>
        </GestureDetector>
      )}
      {organizing && (
        <GestureDetector gesture={resize}>
          <View
            style={styles.handleHit}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Resize"
            accessibilityHint="Drag to change this widget's size, or swipe up or down"
            accessibilityValue={{ text: `${item.w} by ${item.h}` }}
            aria-valuetext={`${item.w} by ${item.h}`}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => {
              const d = e.nativeEvent.actionName === 'increment' ? 1 : -1;
              onResize(item.id, Math.max(1, Math.min(cols, item.w + d)), Math.max(1, Math.min(maxTileRows(cols), item.h + d)));
            }}>
            <View style={[styles.handle, { borderColor: handleColor }]} />
          </View>
        </GestureDetector>
      )}
      {editing && (
        <>
          <GestureDetector gesture={drag}>
            <Pressable
              style={[StyleSheet.absoluteFill, styles.editOverlay]}
              onPressIn={(e) => (pressStart.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })}
              onPress={(e) => {
                // a swipe (scrolling the page) isn't a tap
                const moved = Math.hypot(e.nativeEvent.pageX - pressStart.current.x, e.nativeEvent.pageY - pressStart.current.y);
                if (!justMoved.current && moved < 10) onSettings();
              }}
              accessibilityLabel="Tile settings">
              <View style={styles.badge}>
                <T v="label" style={{ fontSize: 11 }}>{`${item.w}×${item.h}`}</T>
              </View>
            </Pressable>
          </GestureDetector>
          <Pressable onPress={onRemove} hitSlop={10} style={styles.remove} accessibilityRole="button" accessibilityLabel="Remove tile">
            <Icon name="minus" size={16} strokeWidth={3} />
          </Pressable>
          <GestureDetector gesture={resize}>
            <View
            style={styles.handleHit}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Resize"
            accessibilityHint="Drag to change this widget's size, or swipe up or down"
            accessibilityValue={{ text: `${item.w} by ${item.h}` }}
            aria-valuetext={`${item.w} by ${item.h}`}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => {
              const d = e.nativeEvent.actionName === 'increment' ? 1 : -1;
              onResize(item.id, Math.max(1, Math.min(cols, item.w + d)), Math.max(1, Math.min(maxTileRows(cols), item.h + d)));
            }}>
              <View style={[styles.handle, { borderColor: handleColor }]} />
            </View>
          </GestureDetector>
        </>
      )}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  tile: { position: 'absolute', left: 0, top: 0 },
  lifted: { shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 30, shadowOffset: { width: 0, height: 20 }, elevation: 18 },
  cell: { position: 'absolute', borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 22 },
  missing: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: 24 },
  editOverlay: { borderRadius: 24, alignItems: 'center' },
  organizeOverlay: { borderRadius: 24, alignItems: 'flex-end', padding: 8, borderWidth: 0, borderColor: 'transparent' },
  starDot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  priorityPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, minHeight: 28, borderRadius: 14 },
  badge: { marginTop: 10, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.5)' },
  remove: {
    position: 'absolute',
    left: -9,
    top: -9,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.red,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  handleHit: { position: 'absolute', right: 0, bottom: 0, width: 48, height: 48, alignItems: 'flex-end', justifyContent: 'flex-end', padding: 8 },
  handle: { width: 22, height: 22, borderRightWidth: 3.5, borderBottomWidth: 3.5, borderBottomRightRadius: 12 },
});
