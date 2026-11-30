import { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { IconButton, T } from '@/components/controls';
import { PageTitle, Screen } from '@/components/Screen';
import { domainOf, nameOf } from '@/ha/format';
import { useAllEntities } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSheets } from '@/sheets/context';
import { CameraFeed, FeedShade, LiveBadge } from '@/widgets/CameraFeed';

export default function CamerasScreen() {
  const entities = useAllEntities();
  const sheets = useSheets();
  const { bp } = useLayoutMetrics();
  const cameras = useMemo(
    () => Object.values(entities).filter((e) => domainOf(e.entity_id) === 'camera').sort((a, b) => nameOf(a).localeCompare(nameOf(b))),
    [entities],
  );
  const [first, ...rest] = cameras;
  const perRow = bp === 'phone' ? 2 : bp === 'tablet' ? 2 : 3;

  return (
    <Screen>
      <PageTitle title="Cameras" subtitle={`${cameras.length} cameras`} />
      {!first && <T v="caption">No cameras found in Home Assistant.</T>}
      {first && (
        <Pressable
          onPress={() => sheets.open({ kind: 'camera', entityId: first.entity_id })}
          style={{ aspectRatio: bp === 'phone' ? 4 / 3 : 21 / 9, borderRadius: 24, overflow: 'hidden', marginBottom: 14 }}>
          <CameraFeed entity={first} refreshMs={3000} />
          <FeedShade />
          <LiveBadge />
          <View style={{ position: 'absolute', left: 16, bottom: 14 }}>
            <T v="heading">{nameOf(first)}</T>
          </View>
          <View style={{ position: 'absolute', right: 14, bottom: 14 }}>
            <IconButton icon="expand" size={42} onPress={() => sheets.open({ kind: 'camera', entityId: first.entity_id })} />
          </View>
        </Pressable>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {rest.map((c) => (
          <Pressable
            key={c.entity_id}
            onPress={() => sheets.open({ kind: 'camera', entityId: c.entity_id })}
            style={{ flexBasis: `${100 / perRow - 4}%`, flexGrow: 1, aspectRatio: 16 / 10, borderRadius: 20, overflow: 'hidden' }}>
            <CameraFeed entity={c} />
            <FeedShade />
            <LiveBadge />
            <T v="body" style={{ position: 'absolute', left: 12, bottom: 10 }}>{nameOf(c)}</T>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
