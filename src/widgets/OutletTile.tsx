import { View } from 'react-native';

import { Bubble, T, Toggle } from '@/components/controls';
import { nameOf } from '@/ha/format';
import { useEntity, useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { powerSensorFor, wattsText } from '@/ha/roomDevices';
import { openDeviceMenu, useSheets } from '@/sheets/context';
import { colors } from '@/theme';
import { styles, TilePlaceholder, TileShell, useTileStatus, type WidgetProps } from './TileShell';

/**
 * One smart plug or outlet: tap to switch it, press and hold for its menu and schedules.
 * Shows what it's drawing when the plug has its own power sensor.
 */
export function OutletTile({ config, editing, w, h }: WidgetProps) {
  const e = useEntity(config.entityId);
  const { callService, store } = useHass();
  const sheets = useSheets();
  const status = useTileStatus([config.entityId]);
  const pending = useIsPending(config.entityId);
  const powerId = config.entityId ? powerSensorFor(config.entityId, store.entityDevice, (s) => store.get(s)?.attributes.device_class) : undefined;
  const power = useEntity(powerId);
  if (status !== 'ok') return <TilePlaceholder status={status} title={config.title ?? 'outlet'} entityId={config.entityId} editing={editing} w={w} h={h} />;
  const id = config.entityId ?? '';
  const name = config.title ?? nameOf(e, id);
  const on = e?.state === 'on';
  const set = (v: boolean) => callService('switch', v ? 'turn_on' : 'turn_off', { entity_id: id });
  const state = `${on ? 'On' : 'Off'}${wattsText(on, power)}`;
  return (
    <TileShell
      editing={editing}
      active={on}
      onPress={() => set(!on)}
      onLongPress={() => openDeviceMenu(sheets, id, name)}
      longPressLabel="Open details and schedules"
      accessibilityLabel={`${name}, ${state}`}>
      <View style={styles.between}>
        <Bubble icon="plug" color={on ? colors.warm : undefined} iconColor={on ? colors.warmIcon : undefined} loading={pending} />
        {w >= 2 && <Toggle label={name} value={on} onChange={set} scale={0.9} />}
      </View>
      <View style={styles.grow} />
      <T v="body" dark={on} numberOfLines={1}>{name}</T>
      <T v="caption" dark={on} numberOfLines={1}>{state}</T>
    </TileShell>
  );
}
