import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Bubble, Spinner, T, useHaptic } from '@/components/controls';
import { HOLD_MS, HoldAction } from '@/components/holdAction';
import { TILE_CONTENT_SCALE, TileContentScale } from '@/components/tileScale';
import { Glass } from '@/components/Glass';
import { useEntities, useHaReady } from '@/ha/HomeAssistantProvider';
import type { WidgetConfig } from '@/state/dashboards';

export interface WidgetProps {
  config: WidgetConfig;
  /** footprint in grid cells */
  w: number;
  h: number;
  /** tile size in px */
  width: number;
  height: number;
  editing: boolean;
}

export function tileScale(width: number, height: number) {
  return Math.min(2.2, Math.max(1, Math.min(width / 220, height / 130)));
}

/**
 * Glass tile frame. On every widget a tap does its action and press-and-hold opens its details
 * or settings, also when the finger lands on a switch or button inside. Disabled while editing (the grid owns gestures then).
 */
export function TileShell({
  children,
  active,
  onPress,
  onLongPress,
  editing,
  flush,
  style,
  accessibilityLabel,
  accessibilityHint,
  asButton,
  longPressLabel = 'Open details',
}: {
  children: ReactNode;
  active?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  editing: boolean;
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** the whole tile is one control (e.g. a lock): announce it as a button */
  asButton?: boolean;
  /** what press-and-hold does, offered to screen readers as an action */
  longPressLabel?: string;
}) {
  const haptic = useHaptic();
  const hold = onLongPress
    ? () => {
        haptic('medium');
        onLongPress();
      }
    : undefined;
  return (
    <Glass active={active} radius={24} style={[StyleSheet.absoluteFill, style]}>
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityRole={asButton ? 'button' : undefined}
        disabled={editing}
        delayLongPress={HOLD_MS}
        accessibilityActions={hold ? [{ name: 'longpress', label: longPressLabel }] : undefined}
        onAccessibilityAction={(ev) => ev.nativeEvent.actionName === 'longpress' && hold?.()}
        onPress={onPress}
        onLongPress={hold}
        style={[styles.press, !flush && styles.pad]}>
        {({ pressed }) => (
          <>
            {/* press feedback is a light wash on top, never an opacity change: Android's blur
                re-samples (and can lose its glass look) when opacity changes around it */}
            {pressed && !editing && (onPress || onLongPress) && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 24 }]} />}
            <View pointerEvents={editing ? 'none' : 'box-none'} style={{ flex: 1 }}>
              <HoldAction.Provider value={hold}>
                <TileContentScale.Provider value={TILE_CONTENT_SCALE}>{children}</TileContentScale.Provider>
              </HoldAction.Provider>
            </View>
          </>
        )}
      </Pressable>
    </Glass>
  );
}

export type TileStatus = 'loading' | 'missing' | 'ok';

/**
 * Whether a tile can render: 'loading' until the first entity state arrives,
 * 'missing' if an entity doesn't exist (or is unavailable) on the server.
 */
export function useTileStatus(ids: (string | undefined)[]): TileStatus {
  const ready = useHaReady();
  const list = ids.filter((x): x is string => !!x);
  const ents = useEntities(list);
  if (!ready) return 'loading';
  if (list.length === 0) return 'missing';
  // a multi-entity tile is usable as long as one of its entities exists
  return ents.some((e) => e && e.state !== 'unavailable') ? 'ok' : 'missing';
}

/** Spinner while loading; a clear "unavailable" card when the entity isn't there. */
export function TilePlaceholder({
  status,
  title,
  entityId,
  editing,
  w,
  h,
}: {
  status: Exclude<TileStatus, 'ok'>;
  title?: string;
  entityId?: string;
  editing: boolean;
  w: number;
  h: number;
}) {
  const small = w === 1 && h === 1;
  if (status === 'loading') {
    return (
      <TileShell editing={editing}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 }} accessibilityLabel="Loading">
          <Spinner />
          {!small && <T v="caption">{title ? `Loading ${title}…` : 'Loading…'}</T>}
        </View>
      </TileShell>
    );
  }
  return (
    <TileShell editing={editing}>
      <Bubble icon="x" />
      <View style={styles.grow} />
      <T v="body" numberOfLines={1}>{title ?? 'Unavailable'}</T>
      <T v="caption" numberOfLines={small ? 1 : 2}>
        {entityId ? `${entityId} isn't available` : 'No entity selected — tap in edit mode to choose one'}
      </T>
    </TileShell>
  );
}

export const styles = StyleSheet.create({
  press: { flex: 1 },
  pad: { padding: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grow: { flex: 1 },
});
