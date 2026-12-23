import { View } from 'react-native';

import { Bubble, Spinner, T } from '@/components/controls';
import { nameOf, relativeTime } from '@/ha/format';
import { useEntity, useIsPending } from '@/ha/HomeAssistantProvider';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { TILE_CONTENT_SCALE, useTileContentScale } from '@/components/tileScale';
import { coverWillOpen } from './groupActions';
import { LockBadge, lockLabel } from './LockButton';
import { styles, TilePlaceholder, TileShell, tileScale, useTileStatus, type WidgetProps } from './TileShell';
import { useDeviceControl } from './useDeviceControl';

/* ---------------- Lock ---------------- */

export function LockTile({ config, w, h, width, height, editing }: WidgetProps) {
  const e = useEntity(config.entityId);
  const status = useTileStatus([config.entityId]);
  const pending = useIsPending(config.entityId);
  const name = config.title ?? nameOf(e, config.entityId);
  const state = e?.state;
  const locked = state === 'locked';
  const battery = e?.attributes.battery_level as number | undefined;
  // the whole tile is the button: tap to lock or unlock, press and hold for details
  const action = useDeviceControl(config.entityId, name);
  const tileProps = {
    onPress: action.press,
    onLongPress: action.hold,
    // the name comes from the visible text (name + state); the hint says what a tap does
    accessibilityHint: locked ? 'Double tap to unlock' : 'Double tap to lock',
    asButton: true,
  };
  const label = lockLabel(state, pending);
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
          <LockBadge entityId={config.entityId} size={Math.min(84 * scale, width * 0.36, height * 0.36)} />
        </View>
        <T v="heading" style={{ textAlign: 'center' }}>{label}</T>
        <T v="caption" style={{ textAlign: 'center' }}>{action.busy ? ' ' : locked ? 'Tap to unlock' : 'Tap to lock'}</T>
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
          <LockBadge entityId={config.entityId} size={Math.min(52 * scale, height * 0.5)} />
        </View>
      </TileShell>
    );
  }

  // Small tiles: the button sits top-right, name and state underneath.
  return (
    <TileShell editing={editing} {...tileProps}>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <LockBadge entityId={config.entityId} size={42} />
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
  const p = usePalette();
  const status = useTileStatus([config.entityId]);
  const pending = useIsPending(config.entityId);
  const name = config.title ?? nameOf(e, config.entityId);
  const state = e?.state ?? 'unavailable';
  const open = state === 'open' || state === 'opening';
  const moving = state === 'opening' || state === 'closing' || pending;
  const label = { open: 'Open', closed: 'Closed', opening: 'Opening…', closing: 'Closing…', unknown: 'Position unknown', unavailable: 'Offline' }[state] ?? state;
  const since = relativeTime(e?.last_changed);
  // like every other widget: tap opens or closes it, press and hold for details
  const { press, hold } = useDeviceControl(config.entityId, name);
  const actLabel = coverWillOpen(state) ? 'Open' : 'Close';
  const tileProps = { onPress: press, onLongPress: hold, asButton: true, accessibilityHint: `Double tap to ${actLabel.toLowerCase()}` };
  const isGarage = (e?.attributes.device_class as string | undefined) !== 'blind';
  const scale = tileScale(width, height);
  const tone = { frame: p.textFaint, slat: p.scheme === 'light' ? 'rgba(28,28,30,0.2)' : 'rgba(255,255,255,0.4)' };
  // says what a tap does; the whole tile is the button, so this is only its label
  const pill = (height: number, wide = false) => (
    <View style={{ height: height * scale, paddingHorizontal: 16 * scale, borderRadius: (height * scale) / 2, backgroundColor: p.surfaceStrong, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 * scale, opacity: moving ? 0.6 : 1 }}>
      {moving && wide && <Spinner label={null} />}
      <T v="label" style={{ fontSize: 13 * scale }}>{!moving ? actLabel : state === 'opening' || state === 'closing' ? label : 'Working…'}</T>
    </View>
  );
  // garage doors show the door picture at every size; blinds keep a bubble
  const bubble = isGarage ? (
    <View style={{ height: 40 * TILE_CONTENT_SCALE, justifyContent: 'center' }}>{moving ? <Spinner /> : <GarageDoor open={open} width={44} tone={tone} />}</View>
  ) : (
    <Bubble size={38} icon="sofa" color={open ? colors.orange : undefined} loading={moving} />
  );
  if (status !== 'ok') return <TilePlaceholder status={status} title={config.title ?? 'garage door'} entityId={config.entityId} editing={editing} w={w} h={h} />;

  if (w >= 2 && h >= 2) {
    return (
      <TileShell editing={editing} {...tileProps}>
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
        {pill(40, true)}
      </TileShell>
    );
  }

  return (
    <TileShell editing={editing} {...tileProps}>
      <View style={styles.between}>
        {bubble}
        {w >= 2 && pill(32)}
      </View>
      <View style={styles.grow} />
      <T v="body" numberOfLines={1} style={{ fontSize: 15 * scale }}>{name}</T>
      <T v="caption" numberOfLines={1} style={{ fontSize: 12.5 * scale }}>{w >= 2 ? `${label} · ${since}` : label}</T>
    </TileShell>
  );
}
