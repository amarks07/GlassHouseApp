import type { HassEntity } from 'home-assistant-js-websocket';
import { Pressable, View } from 'react-native';

import { brightnessPct, isOn, lightColor, lightSummary, nameOf, relativeTime, supportsBrightness } from '@/ha/format';
import { useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { Bubble, Button, IconButton, Slider, T, Toggle } from './controls';

const rowStyle = { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8 } as const;

export function Divider() {
  const p = usePalette();
  return <View style={{ height: 1, backgroundColor: p.divider }} />;
}

export function LightRow({ entity, onPress }: { entity: HassEntity; onPress?: () => void }) {
  const { callService } = useHass();
  const p = usePalette();
  const pending = useIsPending(entity.entity_id);
  const on = isOn(entity);
  const id = entity.entity_id;
  return (
    <Pressable onPress={onPress} style={{ paddingVertical: 8, gap: 2 }}>
      <View style={rowStyle}>
        <Bubble size={36} icon="bulb" loading={pending} color={on ? lightColor(entity) : undefined} iconColor={on ? colors.warmIcon : undefined} />
        <View style={{ flex: 1 }}>
          <T v="body" numberOfLines={1}>{nameOf(entity)}</T>
          <T v="caption" numberOfLines={1}>{lightSummary(entity)}</T>
        </View>
        <Toggle label={nameOf(entity)} value={on} onChange={(v) => callService('light', v ? 'turn_on' : 'turn_off', { entity_id: id })} />
      </View>
      {supportsBrightness(entity) && (
        <Slider
          value={brightnessPct(entity) / 100}
          color={on ? lightColor(entity) : p.textFaint}
          style={{ marginLeft: 48 }}
          onCommit={(v) =>
            v <= 0.01
              ? callService('light', 'turn_off', { entity_id: id })
              : callService('light', 'turn_on', { entity_id: id, brightness_pct: Math.round(v * 100) })
          }
        />
      )}
    </Pressable>
  );
}

export function LockRow({ entity }: { entity: HassEntity }) {
  const { callService } = useHass();
  const pending = useIsPending(entity.entity_id);
  const locked = entity.state === 'locked';
  const battery = entity.attributes.battery_level as number | undefined;
  return (
    <View style={rowStyle}>
      <Bubble size={40} icon={locked ? 'lock' : 'unlock'} loading={pending} color={locked ? 'rgba(52,199,89,0.9)' : 'rgba(255,159,10,0.95)'} />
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
  const label = { open: 'Open', closed: 'Closed', opening: 'Opening…', closing: 'Closing…' }[entity.state] ?? entity.state;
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
