import { View } from 'react-native';

import { LightFaders } from '@/components/LightFaders';
import { T } from '@/components/controls';
import { isOn } from '@/ha/format';
import { useEntities, useHass } from '@/ha/HomeAssistantProvider';
import { useSheets } from '@/sheets/context';
import { styles, TilePlaceholder, TileShell, useTileStatus, type WidgetProps } from './TileShell';

/** The Rooms tab's lights on a tile: one vertical slider per light, side by side. */
export function LightFadersTile({ config, w, h, height, editing }: WidgetProps) {
  const ids = config.entityIds ?? [];
  const lights = useEntities(ids);
  const status = useTileStatus(ids);
  const sheets = useSheets();
  const { callService } = useHass();
  const title = config.title ?? 'Lights';
  if (status !== 'ok') return <TilePlaceholder status={status} title={title} editing={editing} w={w} h={h} />;
  const onCount = lights.filter(isOn).length;
  // tile padding, header, bubble + name, percentage and switch (at tile text size) take ~236;
  // the slider gets the rest
  const faderH = Math.max(60, height - 236);
  return (
    <TileShell editing={editing} onLongPress={() => sheets.open({ kind: 'light', entityIds: ids, title })}>
      <View style={[styles.between, { marginBottom: 8 }]}>
        <T v="body" numberOfLines={1} style={{ flex: 1 }}>{title}</T>
        <T v="caption">{onCount ? `${onCount} on` : 'All off'}</T>
      </View>
      <LightFaders
        ids={ids}
        lights={lights}
        onSelect={(id) => callService('light', 'toggle', { entity_id: id })}
        onHold={(id) => sheets.open({ kind: 'light', entityIds: ids, title, selected: id })}
        selectHint={() => 'Turns it on or off. Press and hold for color and brightness.'}
        height={faderH}
        stretch
      />
    </TileShell>
  );
}
