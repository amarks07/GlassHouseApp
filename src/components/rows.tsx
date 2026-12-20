import type { HassEntity } from 'home-assistant-js-websocket';
import { View } from 'react-native';

import { nameOf, relativeTime } from '@/ha/format';
import { useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { Bubble, Button, IconButton, T } from './controls';

const rowStyle = { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8 } as const;

export function Divider() {
  const p = usePalette();
  return <View style={{ height: 1, backgroundColor: p.divider }} />;
}

export function LockRow({ entity }: { entity: HassEntity }) {
  const { callService } = useHass();
  const pending = useIsPending(entity.entity_id);
  const locked = entity.state === 'locked';
  const battery = entity.attributes.battery_level as number | undefined;
  return (
    <View style={rowStyle}>
      <Bubble size={40} icon={locked ? 'lock' : 'unlock'} loading={pending} color={locked ? undefined : 'rgba(255,159,10,0.95)'} />
      <View style={{ flex: 1 }}>
        <T v="body" numberOfLines={1}>{nameOf(entity)}</T>
        <T v="caption" style={!locked ? { color: colors.orange } : undefined}>
          {locked ? 'Locked' : entity.state === 'unlocked' ? `Unlocked · ${relativeTime(entity.last_changed)}` : entity.state}
          {battery !== undefined ? ` · ${battery}%` : ''}
        </T>
      </View>
      <Button
        label={locked ? 'Unlock' : 'Lock'}
        kind={locked ? 'glass' : 'warn'}
        loading={pending}
        onPress={() => callService('lock', locked ? 'unlock' : 'lock', { entity_id: entity.entity_id })}
      />
    </View>
  );
}

export function CoverRow({ entity }: { entity: HassEntity }) {
  const { callService } = useHass();
  const pending = useIsPending(entity.entity_id);
  const open = entity.state === 'open' || entity.state === 'opening';
  const label = { open: 'Open', closed: 'Closed', opening: 'Opening…', closing: 'Closing…', unknown: 'Position unknown', unavailable: 'Offline' }[entity.state] ?? entity.state;
  return (
    <View style={rowStyle}>
      <Bubble size={40} icon="garage" loading={pending} color={open ? colors.orange : undefined} />
      <View style={{ flex: 1 }}>
        <T v="body" numberOfLines={1}>{nameOf(entity)}</T>
        <T v="caption">{label} · {relativeTime(entity.last_changed)}</T>
      </View>
      <Button
        label={open ? 'Close' : 'Open'}
        kind={open ? 'warn' : 'glass'}
        loading={pending}
        onPress={() => callService('cover', open ? 'close_cover' : 'open_cover', { entity_id: entity.entity_id })}
      />
    </View>
  );
}

export function ClimateRow({ entity }: { entity: HassEntity }) {
  const { callService } = useHass();
  const pending = useIsPending(entity.entity_id);
  const target = Number(entity.attributes.temperature ?? 0);
  const step = (entity.attributes.target_temp_step as number | undefined) ?? 1;
  const set = (t: number) => callService('climate', 'set_temperature', { entity_id: entity.entity_id, temperature: t });
  return (
    <View style={rowStyle}>
      <Bubble size={40} icon="thermo" loading={pending} color={colors.heat} />
      <View style={{ flex: 1 }}>
        <T v="body" numberOfLines={1}>{nameOf(entity)}</T>
        <T v="caption">
          {String(entity.attributes.hvac_action ?? entity.state)}
          {entity.attributes.current_temperature !== undefined ? ` · now ${entity.attributes.current_temperature}°` : ''}
        </T>
      </View>
      <IconButton icon="minus" size={40} onPress={() => set(target - step)} accessibilityLabel="Lower" />
      <T style={{ fontSize: 26, fontWeight: '300', minWidth: 52, textAlign: 'center' }}>{target}°</T>
      <IconButton icon="plus" size={40} onPress={() => set(target + step)} accessibilityLabel="Raise" />
    </View>
  );
}
