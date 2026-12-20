import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Bubble, Button, Spinner, T, useHaptic } from '@/components/controls';
import { nameOf, relativeTime } from '@/ha/format';
import { useEntity, useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { TILE_CONTENT_SCALE, useTileContentScale } from '@/components/tileScale';
import { LockButton, lockLabel, UNLOCK_HOLD_MS, useLockAction } from './LockButton';
import { styles, TilePlaceholder, TileShell, tileScale, useTileStatus, type WidgetProps } from './TileShell';

/* ---------------- Lock ---------------- */

export function LockTile({ config, w, h, width, height, editing }: WidgetProps) {
  const e = useEntity(config.entityId);
  const status = useTileStatus([config.entityId]);
  const pending = useIsPending(config.entityId);
  const [hint, setHint] = useState<string | null>(null);
  const name = config.title ?? nameOf(e, config.entityId);
  const state = e?.state;
  const locked = state === 'locked';
  const battery = e?.attributes.battery_level as number | undefined;
  // the whole tile is the lock button: tap to lock, press and hold to unlock
  const action = useLockAction(config.entityId, setHint);
  const tileProps = {
    onPress: action.press,
    onLongPress: locked ? action.longPress : undefined,
    delayLongPress: UNLOCK_HOLD_MS,
    // the name comes from the visible text (name + state); the hint says what tap / hold do
    accessibilityHint: action.hint,
    asButton: true,
  };
  const label = hint ?? lockLabel(state, pending);
  const scale = tileScale(width, height);
  if (status !== 'ok') return <TilePlaceholder status={status} title={config.title ?? 'lock'} entityId={config.entityId} editing={editing} w={w} h={h} />;
  if (!config.entityId) return null;

  // Big tiles: the lock button is the centrepiece.
  if (w >= 2 && h >= 2) {
    return (
      <TileShell editing={editing} {...tileProps}>
        <View style={styles.between}>
          <T v="body" numberOfLines={1} style={{ flex: 1 }}>{name}</T>
          {battery !== undefined && <T v="caption">{battery}%</T>}
        </View>
        <View style={[styles.grow, { alignItems: 'center', justifyContent: 'center' }]}>
          <LockButton insideTile entityId={config.entityId} size={Math.min(84 * scale, width * 0.36, height * 0.36)} onHint={setHint} />
        </View>
        <T v="heading" style={{ textAlign: 'center' }}>{label}</T>
        <T v="caption" style={{ textAlign: 'center' }}>{locked ? 'Hold to unlock' : 'Tap to lock'}</T>
      </TileShell>
    );
  }

  // Wide tiles: name and state on the left, the lock button on the right.
  if (w >= 2) {
    return (
      <TileShell editing={editing} {...tileProps}>
        <View style={[styles.row, { flex: 1 }]}>
          <View style={styles.grow}>
            <T v="body" numberOfLines={1}>{name}</T>
            <T v="caption" numberOfLines={1}>
              {label}
              {battery !== undefined ? ` · ${battery}%` : ''}
            </T>
          </View>
          <LockButton insideTile entityId={config.entityId} size={Math.min(52 * scale, height * 0.5)} onHint={setHint} />
        </View>
      </TileShell>
    );
  }

  // Small tiles: the button sits top-right, name and state underneath.
  return (
    <TileShell editing={editing} {...tileProps}>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <LockButton insideTile entityId={config.entityId} size={42} onHint={setHint} />
      </View>
      <View style={styles.grow} />
      <T v="body" numberOfLines={1}>{name}</T>
      <T v="caption" numberOfLines={1}>{label}</T>
    </TileShell>
  );
}

/* ---------------- Cover / garage door ---------------- */

/** The garage door picture: a frame with slats; fewer slats (and orange) when it's open. */
export function GarageDoor({ open, moving, width: dw, tone }: { open: boolean; moving?: boolean; width: number; tone: { frame: string; slat: string } }) {
  const k = useTileContentScale();
  const w = dw * k;
  const slats = open ? 2 : 5;
  const slatH = Math.max(4, w * 0.07);
  return (
    <View style={{ width: w, alignItems: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ width: w, borderWidth: Math.max(1.5, w * 0.015), borderBottomWidth: 0, borderColor: open ? colors.orange : tone.frame, borderTopLeftRadius: w * 0.06, borderTopRightRadius: w * 0.06, padding: w * 0.05, gap: w * 0.035, height: w * 0.62, justifyContent: 'flex-start' }}>
        {Array.from({ length: slats }).map((_, i) => (
          <View key={i} style={{ height: slatH, borderRadius: slatH / 3, backgroundColor: open ? 'rgba(255,159,10,0.55)' : tone.slat, opacity: moving ? 0.6 : 1 }} />
        ))}
      </View>
    </View>
  );
}

export function CoverTile({ config, w, h, width, height, editing }: WidgetProps) {
  const e = useEntity(config.entityId);
  const { callService } = useHass();
  const haptic = useHaptic();
  const p = usePalette();
  const status = useTileStatus([config.entityId]);
  const pending = useIsPending(config.entityId);
  const name = config.title ?? nameOf(e, config.entityId);
  const state = e?.state ?? 'unavailable';
  const open = state === 'open' || state === 'opening';
  const moving = state === 'opening' || state === 'closing' || pending;
  const label = { open: 'Open', closed: 'Closed', opening: 'Opening…', closing: 'Closing…', unknown: 'Position unknown', unavailable: 'Offline' }[state] ?? state;
  const since = relativeTime(e?.last_changed);
  const act = () => {
    haptic('medium');
    if (config.entityId) callService('cover', open ? 'close_cover' : 'open_cover', { entity_id: config.entityId });
  };
  const actLabel = open ? 'Close' : 'Open';
  const isGarage = (e?.attributes.device_class as string | undefined) !== 'blind';
  const scale = tileScale(width, height);
  const tone = { frame: p.textFaint, slat: p.scheme === 'light' ? 'rgba(28,28,30,0.2)' : 'rgba(255,255,255,0.4)' };
  // garage doors show the door picture at every size; blinds keep a bubble
  const bubble = isGarage ? (
    <View style={{ height: 40 * TILE_CONTENT_SCALE, justifyContent: 'center' }}>{moving ? <Spinner /> : <GarageDoor open={open} width={44} tone={tone} />}</View>
  ) : (
    <Bubble size={38} icon="sofa" color={open ? colors.orange : undefined} loading={moving} />
  );
  if (status !== 'ok') return <TilePlaceholder status={status} title={config.title ?? 'garage door'} entityId={config.entityId} editing={editing} w={w} h={h} />;

  if (w >= 2 && h >= 2) {
    return (
      <TileShell editing={editing}>
        <View style={styles.row}>
          {bubble}
          <View style={styles.grow}>
            <T v="body" numberOfLines={1} style={{ fontSize: 15 * scale }}>{name}</T>
            <T v="caption" style={{ fontSize: 12.5 * scale }}>{label} · {since}</T>
          </View>
        </View>
        <View style={[styles.grow, { alignItems: 'center', justifyContent: 'center' }]}>
          <GarageDoor open={open} moving={moving} width={Math.min(130 * scale, width * 0.5, height * 0.55)} tone={tone} />
        </View>
        <Pressable onLongPress={act} delayLongPress={500} disabled={moving}>
          <View style={{ height: 40 * scale, borderRadius: 20 * scale, backgroundColor: p.surfaceStrong, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 * scale, opacity: moving ? 0.6 : 1 }}>
            {moving && <Spinner />}
            <T v="label" style={{ fontSize: 13 * scale }}>{moving ? (state === 'opening' || state === 'closing' ? label : 'Working…') : `Hold to ${actLabel.toLowerCase()}`}</T>
          </View>
        </Pressable>
      </TileShell>
    );
  }

  return (
    <TileShell editing={editing} onLongPress={act}>
      <View style={styles.between}>
        {bubble}
        {w >= 2 && <Button label={actLabel} onPress={act} loading={moving} scale={scale} style={{ minHeight: 32 * scale }} />}
      </View>
      <View style={styles.grow} />
      <T v="body" numberOfLines={1} style={{ fontSize: 15 * scale }}>{name}</T>
      <T v="caption" numberOfLines={1} style={{ fontSize: 12.5 * scale }}>{w >= 2 ? `${label} · ${since}` : label}</T>
    </TileShell>
  );
}
