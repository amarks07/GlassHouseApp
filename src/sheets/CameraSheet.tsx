import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';

import { Chip, IconButton, T } from '@/components/controls';
import { useOrderedCameras } from '@/ha/cameras';
import { nameOf } from '@/ha/format';
import { useAllEntities, useEntity, useHass } from '@/ha/HomeAssistantProvider';
import { CameraFeed, FeedShade, LiveBadge } from '@/widgets/CameraFeed';

export const CAMERA_ASPECT_RATIO = 16 / 9;

export function CameraSheet({ entityId, reason, onClose }: { entityId: string; reason?: string; onClose: () => void }) {
  const [current, setCurrent] = useState(entityId);
  // the LIVE badge only shows while live video is playing
  const [live, setLive] = useState(false);
  const { status } = useHass();
  const e = useEntity(current);
  const all = useAllEntities();
  const cameras = useOrderedCameras();
  const insets = useSafeAreaInsets();

  return (
    <View style={{ flex: 1, backgroundColor: '#111' }}>
      <CameraFeed entity={e} live refreshMs={1500} contentFit="contain" onLiveChange={setLive} />
      <FeedShade />
      <View style={{ position: 'absolute', top: insets.top + 16, left: insets.left + 20, right: insets.right + 20, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T v="title" media numberOfLines={1}>{nameOf(e, current)}</T>
          {e?.state === 'unavailable' ? (
            <T v="caption" media>Unavailable</T>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
              {live ? <LiveBadge inline /> : <T v="caption" media>{status === 'connected' ? 'Starting live view…' : 'Not connected'}</T>}
              {reason ? <T v="caption" media>{reason}</T> : null}
            </View>
          )}
        </View>
        <IconButton icon="x" size={44} onPress={onClose} accessibilityLabel="Close camera" />
      </View>
      {cameras.length > 1 && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom, paddingVertical: 14 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }}>
            {cameras.map((id) => (
              <Chip key={id} icon="cam" label={nameOf(all[id], id)} active={id === current} onPress={() => setCurrent(id)} />
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}
