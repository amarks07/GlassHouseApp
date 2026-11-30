import { Pressable, View } from 'react-native';

import { Bubble, Button, T, useHaptic } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { nameOf, relativeTime } from '@/ha/format';
import { useEntity, useHass } from '@/ha/HomeAssistantProvider';
import { colors } from '@/theme';
import { styles, TileShell, type WidgetProps } from './TileShell';

/* ---------------- Lock ---------------- */

export function LockTile({ config, w, h, editing }: WidgetProps) {
  const e = useEntity(config.entityId);
  const { callService } = useHass();
  const haptic = useHaptic();
  const name = config.title ?? nameOf(e, config.entityId);
  const state = e?.state ?? 'unavailable';
  const locked = state === 'locked';
  const busy = state === 'locking' || state === 'unlocking';
  const battery = e?.attributes.battery_level as number | undefined;
  const label = busy ? (state === 'locking' ? 'Locking…' : 'Unlocking…') : locked ? 'Locked' : state === 'unlocked' ? 'Unlocked' : state;
  const tint = locked ? 'rgba(52,199,89,0.9)' : 'rgba(255,159,10,0.95)';
  const run = (svc: 'lock' | 'unlock') => {
    haptic('medium');
    if (config.entityId) callService('lock', svc, { entity_id: config.entityId });
  };
  // Unlocking from a tile needs a press-and-hold so it can't happen by accident.
  const action = locked ? () => run('unlock') : () => run('lock');

  if (w >= 2 && h >= 2) {
    return (
      <TileShell editing={editing}>
        <View style={styles.between}>
          <T v="body" numberOfLines={1}>{name}</T>
          {battery !== undefined && <T v="caption">{battery}%</T>}
        </View>
        <View style={[styles.grow, { alignItems: 'center', justifyContent: 'center' }]}>
          <Pressable
            accessibilityLabel={locked ? 'Hold to unlock' : 'Lock'}
            onPress={locked ? undefined : action}
            onLongPress={locked ? action : undefined}
            delayLongPress={600}
            style={{
              width: 84,
              height: 84,
              borderRadius: 42,
              backgroundColor: tint,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 6,
              borderColor: locked ? 'rgba(52,199,89,0.35)' : 'rgba(255,159,10,0.35)',
            }}>
            <Icon name={locked ? 'lock' : 'unlock'} size={36} strokeWidth={1.7} />
          </Pressable>
        </View>
        <T v="heading" style={{ textAlign: 'center' }}>{label}</T>
        <T v="caption" style={{ textAlign: 'center' }}>{locked ? 'Hold to unlock' : 'Tap to lock'}</T>
      </TileShell>
    );
  }

  return (
    <TileShell editing={editing} onLongPress={locked ? action : undefined} onPress={locked ? undefined : action}>
      <View style={styles.between}>
        <Bubble icon={locked ? 'lock' : 'unlock'} color={tint} />
        {w >= 2 && (
          <Pressable onLongPress={locked ? action : undefined} onPress={locked ? undefined : action} delayLongPress={500} hitSlop={8}>
            <View style={{ paddingHorizontal: 14, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.22)', justifyContent: 'center' }}>
              <T v="label">{locked ? 'Hold to unlock' : 'Lock'}</T>
            </View>
          </Pressable>
        )}
      </View>
      <View style={styles.grow} />
      <T v="body" numberOfLines={1}>{name}</T>
      <T v="caption" numberOfLines={1}>
        {label}
        {w >= 2 && battery !== undefined ? ` · ${battery}%` : ''}
      </T>
    </TileShell>
  );
}

/* ---------------- Cover / garage door ---------------- */

export function CoverTile({ config, w, h, editing }: WidgetProps) {
  const e = useEntity(config.entityId);
  const { callService } = useHass();
  const haptic = useHaptic();
  const name = config.title ?? nameOf(e, config.entityId);
  const state = e?.state ?? 'unavailable';
  const open = state === 'open' || state === 'opening';
  const moving = state === 'opening' || state === 'closing';
  const label = { open: 'Open', closed: 'Closed', opening: 'Opening…', closing: 'Closing…' }[state] ?? state;
  const since = relativeTime(e?.last_changed);
  const act = () => {
    haptic('medium');
    if (config.entityId) callService('cover', open ? 'close_cover' : 'open_cover', { entity_id: config.entityId });
  };
  const actLabel = open ? 'Close' : 'Open';
  const isGarage = (e?.attributes.device_class as string | undefined) !== 'blind';
  const bubble = <Bubble icon={isGarage ? 'garage' : 'sofa'} color={open ? colors.orange : 'rgba(255,255,255,0.2)'} />;

  if (w >= 2 && h >= 2) {
    const slats = open ? 2 : 5;
    return (
      <TileShell editing={editing}>
        <View style={styles.row}>
          {bubble}
          <View style={styles.grow}>
            <T v="body" numberOfLines={1}>{name}</T>
            <T v="caption">{label} · {since}</T>
          </View>
        </View>
        <View style={[styles.grow, { alignItems: 'center', justifyContent: 'center' }]}>
          <View style={{ width: '62%', maxWidth: 150, borderWidth: 2, borderBottomWidth: 0, borderColor: 'rgba(255,255,255,0.55)', borderTopLeftRadius: 8, borderTopRightRadius: 8, padding: 7, gap: 5 }}>
            {Array.from({ length: slats }).map((_, i) => (
              <View key={i} style={{ height: 10, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.35)' }} />
            ))}
          </View>
        </View>
        <Pressable onLongPress={act} delayLongPress={500} disabled={moving}>
          <View style={{ height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center', opacity: moving ? 0.5 : 1 }}>
            <T v="label">Hold to {actLabel.toLowerCase()}</T>
          </View>
        </Pressable>
      </TileShell>
    );
  }

  return (
    <TileShell editing={editing} onLongPress={act}>
      <View style={styles.between}>
        {bubble}
        {w >= 2 && <Button label={actLabel} onPress={act} style={{ minHeight: 32 }} />}
      </View>
      <View style={styles.grow} />
      <T v="body" numberOfLines={1}>{name}</T>
      <T v="caption" numberOfLines={1}>{w >= 2 ? `${label} · ${since}` : label}</T>
    </TileShell>
  );
}
