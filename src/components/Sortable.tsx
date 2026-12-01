import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, type LayoutChangeEvent, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { useHaptic } from './controls';

/**
 * Press-and-hold, then drag to reorder. Works as a list (columns = 1) or a grid of equal
 * items. Items are drawn in a stable order and only their positions move, so the drag gesture
 * is never cancelled by a re-render. A quick swipe still scrolls the page.
 * Screen readers get "Move earlier" / "Move later" actions on every item.
 */
export function Sortable({
  data,
  onReorder,
  renderItem,
  itemHeight,
  columns = 1,
  gap = 0,
  enabled = true,
  labelOf,
}: {
  data: string[];
  onReorder: (keys: string[]) => void;
  renderItem: (key: string, state: { dragging: boolean; index: number; move: (d: -1 | 1) => void; canEarlier: boolean; canLater: boolean }) => ReactNode;
  /** height of one item; with columns > 1 it may depend on the measured item width */
  itemHeight: number | ((itemWidth: number) => number);
  columns?: number;
  gap?: number;
  enabled?: boolean;
  /** spoken name of an item, for the move actions on the whole item. Leave it out when an
   *  item holds its own controls (a switch) and put the actions on a handle with `move`. */
  labelOf?: (key: string) => string;
}) {
  const [width, setWidth] = useState(0);
  const [order, setOrder] = useState(data);
  const [prev, setPrev] = useState(data);
  const [dragKey, setDragKey] = useState<string | null>(null);
  // the latest order for gesture callbacks (which may hold an older render's closure)
  const orderRef = useRef(order);
  useEffect(() => {
    orderRef.current = order;
  }, [order]);
  // follow outside changes when nothing is being dragged
  if (prev !== data && !dragKey) {
    setPrev(data);
    setOrder(data);
  }
  const itemW = width ? (width - gap * (columns - 1)) / columns : 0;
  const itemH = typeof itemHeight === 'function' ? itemHeight(itemW) : itemHeight;
  const rows = Math.ceil(order.length / columns);
  const slot = (i: number) => ({ x: (i % columns) * (itemW + gap), y: Math.floor(i / columns) * (itemH + gap) });
  const indexAt = (x: number, y: number) => {
    const c = Math.max(0, Math.min(columns - 1, Math.floor((x + itemW / 2) / (itemW + gap))));
    const r = Math.max(0, Math.min(rows - 1, Math.floor((y + itemH / 2) / (itemH + gap))));
    return Math.min(order.length - 1, r * columns + c);
  };
  const moveTo = (key: string, to: number) => {
    setOrder((o) => {
      const from = o.indexOf(key);
      if (from === to || from < 0) return o;
      const next = [...o];
      next.splice(from, 1);
      next.splice(to, 0, key);
      return next;
    });
  };

  return (
    <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} style={{ height: width ? rows * itemH + Math.max(0, rows - 1) * gap : undefined }}>
      {width > 0 &&
        // stable render order (data as first given), positions come from `order`
        [...data].sort().map((key) => {
          const index = order.indexOf(key);
          if (index < 0) return null;
          return (
            <SortableItem
              key={key}
              target={slot(index)}
              width={itemW}
              height={itemH}
              enabled={enabled && order.length > 1}
              dragging={dragKey === key}
              label={labelOf?.(key)}
              canEarlier={index > 0}
              canLater={index < order.length - 1}
              onStart={() => setDragKey(key)}
              onMove={(x, y) => moveTo(key, indexAt(x, y))}
              onEnd={() => {
                setDragKey(null);
                setPrev(data);
                onReorder(orderRef.current);
              }}
              onStep={(d) => {
                const next = [...order];
                next.splice(index, 1);
                next.splice(index + d, 0, key);
                setOrder(next);
                onReorder(next);
              }}>
              {renderItem(key, {
                dragging: dragKey === key,
                index,
                canEarlier: index > 0,
                canLater: index < order.length - 1,
                move: (d) => {
                  const next = [...order];
                  next.splice(index, 1);
                  next.splice(Math.max(0, Math.min(order.length - 1, index + d)), 0, key);
                  setOrder(next);
                  onReorder(next);
                },
              })}
            </SortableItem>
          );
        })}
    </View>
  );
}

function SortableItem({
  target,
  width,
  height,
  enabled,
  dragging,
  label,
  canEarlier,
  canLater,
  onStart,
  onMove,
  onEnd,
  onStep,
  children,
}: {
  target: { x: number; y: number };
  width: number;
  height: number;
  enabled: boolean;
  dragging: boolean;
  label?: string;
  canEarlier: boolean;
  canLater: boolean;
  onStart: () => void;
  onMove: (x: number, y: number) => void;
  onEnd: () => void;
  onStep: (d: number) => void;
  children: ReactNode;
}) {
  const haptic = useHaptic();
  const [pos] = useState(() => new Animated.ValueXY(target));
  const [lift] = useState(() => new Animated.Value(0));
  const start = useRef(target);
  const active = useRef(false);

  // glide into the new slot when the order changes (the dragged item follows the finger instead)
  useEffect(() => {
    if (active.current) return;
    Animated.spring(pos, { toValue: target, useNativeDriver: false, speed: 18, bounciness: 4 }).start();
  }, [target.x, target.y, pos]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    Animated.spring(lift, { toValue: dragging ? 1 : 0, useNativeDriver: false, speed: 20 }).start();
  }, [dragging, lift]);

  const pan = usePanGesture({
    runOnJS: true,
    enabled,
    activateAfterLongPress: 280,
    onActivate: () => {
      active.current = true;
      start.current = target;
      haptic('medium');
      onStart();
    },
    onUpdate: (e) => {
      if (!active.current) return;
      const x = start.current.x + e.translationX;
      const y = start.current.y + e.translationY;
      pos.setValue({ x, y });
      onMove(x, y);
    },
    onFinalize: () => {
      if (!active.current) return;
      active.current = false;
      haptic('select');
      onEnd();
    },
  });

  // when the drag ends, settle into the final slot
  useEffect(() => {
    if (!dragging && !active.current) Animated.spring(pos, { toValue: target, useNativeDriver: false, speed: 18, bounciness: 4 }).start();
  }, [dragging]); // eslint-disable-line react-hooks/exhaustive-deps

  const actions = [...(canEarlier ? [{ name: 'earlier', label: 'Move earlier' }] : []), ...(canLater ? [{ name: 'later', label: 'Move later' }] : [])];
  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        accessible={!!label}
        accessibilityLabel={label}
        accessibilityHint={label ? 'Press and hold, then drag to reorder' : undefined}
        accessibilityActions={label ? actions : undefined}
        onAccessibilityAction={(e) => onStep(e.nativeEvent.actionName === 'earlier' ? -1 : 1)}
        style={{
          position: 'absolute',
          width,
          height,
          zIndex: dragging ? 10 : 1,
          transform: [{ translateX: pos.x }, { translateY: pos.y }, { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) }],
          shadowColor: '#000',
          shadowOpacity: lift.interpolate({ inputRange: [0, 1], outputRange: [0, 0.35] }),
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 10 },
        }}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
}
