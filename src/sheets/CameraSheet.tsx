import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Chip, IconButton, T } from '@/components/controls';
import { domainOf, nameOf } from '@/ha/format';
import { useAllEntities, useEntity } from '@/ha/HomeAssistantProvider';
import { CameraFeed, FeedShade, LiveBadge } from '@/widgets/CameraFeed';

export const CAMERA_ASPECT_RATIO = 16 / 9;

export function CameraSheet({ entityId, onClose }: { entityId: string; onClose: () => void }) {
  const [current, setCurrent] = useState(entityId);
  const e = useEntity(current);
  const all = useAllEntities();
  const cameras = useMemo(() => Object.keys(all).filter((id) => domainOf(id) === 'camera').sort(), [all]);

  return (
    <View style={{ flex: 1, backgroundColor: '#111' }}>
      <CameraFeed entity={e} live refreshMs={1500} contentFit="contain" />
      <FeedShade />
      <View style={{ position: 'absolute', top: 16, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T v="title" numberOfLines={1}>{nameOf(e, current)}</T>
          <T v="caption">{e?.state === 'unavailable' ? 'Unavailable' : 'Live view'}</T>
        </View>
        <IconButton icon="x" size={38} onPress={onClose} accessibilityLabel="Close" />
      </View>
      <LiveBadge />
      {cameras.length > 1 && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingVertical: 12 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
            {cameras.map((id) => (
              <Chip key={id} icon="cam" label={nameOf(all[id], id)} active={id === current} onPress={() => setCurrent(id)} />
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}
