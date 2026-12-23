import type { HassEntity } from 'home-assistant-js-websocket';
import { Pressable, View } from 'react-native';

import { Bubble, T, Toggle } from '@/components/controls';
import { isOn, lightColor, lightSummary, nameOf } from '@/ha/format';
import { useEntities, useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { HOLD_MS, HoldAction } from '@/components/holdAction';
import { useSheets } from '@/sheets/context';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { styles, TilePlaceholder, TileShell, useTileStatus, type WidgetProps } from './TileShell';

/** A list of lights, each with its own toggle; tap a row to switch it, hold it for that light's full controls. */
export function LightGroupTile({ config, w, h, height, editing }: WidgetProps) {
  const ids = config.entityIds ?? [];
  const lights = useEntities(ids);
  const { callService } = useHass();
  const sheets = useSheets();
  const p = usePalette();
  const status = useTileStatus(ids);
  const onCount = lights.filter(isOn).length;
  const title = config.title ?? 'Lights';
  const openAll = () => sheets.open({ kind: 'light', entityIds: ids, title });
  const anyOn = onCount > 0;
  const toggleAll = () => callService('light', anyOn ? 'turn_off' : 'turn_on', { entity_id: ids });
  if (status !== 'ok') return <TilePlaceholder status={status} title={title} editing={editing} w={w} h={h} />;

  if (w === 1) {
    return (
      <TileShell editing={editing} active={anyOn} onPress={toggleAll} onLongPress={openAll}>
        <Bubble icon="bulb" color={anyOn ? colors.warm : undefined} iconColor={anyOn ? colors.warmIcon : undefined} />
        <View style={styles.grow} />
        <T v="body" dark={anyOn} numberOfLines={1}>{title}</T>
        <T v="caption" dark={anyOn}>{onCount} of {ids.length} on</T>
      </TileShell>
    );
  }

  const rowH = 46;
  const visible = Math.max(1, Math.floor((height - 56) / rowH));
  return (
    <TileShell editing={editing} onLongPress={openAll}>
      <View style={[styles.between, { marginBottom: 6 }]}>
        <T v="body">{title}</T>
        <T v="caption">{onCount} on</T>
      </View>
      {lights.slice(0, visible).map((l, i) => (
        <LightListRow
          key={ids[i]}
          id={ids[i]}
          light={l}
          height={rowH}
          divider={p.divider}
          onOpen={() => sheets.open({ kind: 'light', entityIds: ids, title, selected: ids[i] })}
          onToggle={() => callService('light', 'toggle', { entity_id: ids[i] })}
        />
      ))}
      {lights.length > visible && <T v="caption">+{lights.length - visible} more</T>}
    </TileShell>
  );
}

function LightListRow({
  id,
  light,
  height,
  divider,
  onOpen,
  onToggle,
}: {
  id: string;
  light: HassEntity | undefined;
  height: number;
  divider: string;
  onOpen: () => void;
  onToggle: () => void;
}) {
  const pending = useIsPending(id);
  const on = isOn(light);
  return (
    <HoldAction.Provider value={onOpen}>
    <Pressable onPress={onToggle} onLongPress={onOpen} delayLongPress={HOLD_MS} style={{ height, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: divider }}>
      <Bubble size={30} icon="bulb" loading={pending} color={on ? lightColor(light) : undefined} iconColor={on ? colors.warmIcon : undefined} />
      <View style={styles.grow}>
        <T v="label" numberOfLines={1}>{nameOf(light, id)}</T>
        <T v="caption" numberOfLines={1} style={{ fontSize: 11.5 }}>{lightSummary(light)}</T>
      </View>
      <Toggle label={nameOf(light, id)} value={on} scale={0.8} onChange={onToggle} />
    </Pressable>
    </HoldAction.Provider>
  );
}
