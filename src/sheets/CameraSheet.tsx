import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Chip, IconButton, T } from '@/components/controls';
import { useOrderedCameras } from '@/ha/cameras';
import { nameOf } from '@/ha/format';
import { useAllEntities, useEntity } from '@/ha/HomeAssistantProvider';
import { CameraFeed, FeedShade, LiveBadge } from '@/widgets/CameraFeed';

export const CAMERA_ASPECT_RATIO = 16 / 9;

export function CameraSheet({ entityId, reason, onClose }: { entityId: string; reason?: string; onClose: () => void }) {
  const [current, setCurrent] = useState(entityId);
  const e = useEntity(current);
  const all = useAllEntities();
  const cameras = useOrderedCameras();

  return (
    <View style={{ flex: 1, backgroundColor: '#111' }}>
      <CameraFeed entity={e} live refreshMs={1500} contentFit="contain" />
      <FeedShade />
      <View style={{ position: 'absolute', top: 52, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T v="title" media numberOfLines={1}>{nameOf(e, current)}</T>
          {e?.state === 'unavailable' ? (
            <T v="caption" media>Unavailable</T>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
              <LiveBadge inline />
              {reason ? <T v="caption" media>{reason}</T> : null}
            </View>
          )}
        </View>
        <IconButton icon="x" size={44} onPress={onClose} accessibilityLabel="Close camera" />
      </View>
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
