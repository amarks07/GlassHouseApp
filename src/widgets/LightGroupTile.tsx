import { Pressable, View } from 'react-native';

import { Bubble, T, Toggle } from '@/components/controls';
import { isOn, lightColor, lightSummary, nameOf } from '@/ha/format';
import { useEntities, useHass } from '@/ha/HomeAssistantProvider';
import { useSheets } from '@/sheets/context';
import { colors } from '@/theme';
import { styles, TileShell, type WidgetProps } from './TileShell';

/** A list of lights, each with its own toggle; tap a row for that light's full controls. */
export function LightGroupTile({ config, w, h, height, editing }: WidgetProps) {
  const ids = config.entityIds ?? [];
  const lights = useEntities(ids);
  const { callService } = useHass();
  const sheets = useSheets();
  const onCount = lights.filter(isOn).length;
  const title = config.title ?? 'Lights';
  const openAll = () => sheets.open({ kind: 'light', entityIds: ids, title });
  const anyOn = onCount > 0;

  if (w === 1) {
    return (
      <TileShell editing={editing} active={anyOn} onPress={openAll} onLongPress={openAll}>
        <Bubble icon="bulb" color={anyOn ? colors.warm : 'rgba(255,255,255,0.2)'} iconColor={anyOn ? colors.warmIcon : '#fff'} />
        <View style={styles.grow} />
        <T v="body" dark={anyOn} numberOfLines={1}>{title}</T>
        <T v="caption" dark={anyOn}>{onCount} of {ids.length} on</T>
      </TileShell>
    );
  }

  const rowH = 46;
  const visible = Math.max(1, Math.floor((height - 56) / rowH));
  return (
    <TileShell editing={editing} onPress={openAll} onLongPress={openAll}>
      <View style={[styles.between, { marginBottom: 6 }]}>
        <T v="body">{title}</T>
        <T v="caption">{onCount} on</T>
      </View>
      {lights.slice(0, visible).map((l, i) => {
        const on = isOn(l);
        return (
          <Pressable
            key={ids[i]}
            onPress={() => sheets.open({ kind: 'light', entityIds: ids, title, selected: ids[i] })}
            style={{ height: rowH, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: colors.divider }}>
            <Bubble size={30} icon="bulb" color={on ? lightColor(l) : 'rgba(255,255,255,0.15)'} iconColor={on ? colors.warmIcon : '#fff'} />
            <View style={styles.grow}>
              <T v="label" numberOfLines={1}>{nameOf(l, ids[i])}</T>
              <T v="caption" numberOfLines={1} style={{ fontSize: 11.5 }}>{lightSummary(l)}</T>
            </View>
            <Toggle value={on} scale={0.8} onChange={() => callService('light', 'toggle', { entity_id: ids[i] })} />
          </Pressable>
        );
      })}
      {lights.length > visible && <T v="caption">+{lights.length - visible} more</T>}
    </TileShell>
  );
}
