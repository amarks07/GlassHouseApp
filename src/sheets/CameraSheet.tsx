import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Chip, IconButton, T } from '@/components/controls';
import { domainOf, nameOf } from '@/ha/format';
import { useAllEntities, useEntity } from '@/ha/HomeAssistantProvider';
import { CameraFeed, FeedShade, LiveBadge } from '@/widgets/CameraFeed';

export function CameraSheet({ entityId, isPhone, onClose }: { entityId: string; isPhone: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState(entityId);
  const e = useEntity(current);
  const all = useAllEntities();
  const cameras = useMemo(() => Object.keys(all).filter((id) => domainOf(id) === 'camera').sort(), [all]);

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T v="title" numberOfLines={1}>{nameOf(e, current)}</T>
          <T v="caption">{e?.state === 'unavailable' ? 'Unavailable' : 'Live view'}</T>
        </View>
        <IconButton icon="x" size={38} onPress={onClose} accessibilityLabel="Close" />
      </View>
      <View style={{ aspectRatio: isPhone ? 4 / 3 : 16 / 9, borderRadius: 22, overflow: 'hidden', backgroundColor: '#111' }}>
        <CameraFeed entity={e} live refreshMs={1500} />
        <FeedShade />
        <LiveBadge />
      </View>
      {cameras.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {cameras.map((id) => (
            <Chip key={id} icon="cam" label={nameOf(all[id], id)} active={id === current} onPress={() => setCurrent(id)} />
          ))}
        </ScrollView>
      )}
    </View>
  );
}
