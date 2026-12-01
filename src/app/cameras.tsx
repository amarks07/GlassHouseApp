import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, IconButton, T } from '@/components/controls';
import { Enter } from '@/components/Enter';
import { PageTitle, Screen } from '@/components/Screen';
import { useOrderedCameras } from '@/ha/cameras';
import { nameOf } from '@/ha/format';
import { useAllEntities } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSheets } from '@/sheets/context';
import { useSettings } from '@/state/settings';
import { CameraFeed, FeedShade, LiveBadge } from '@/widgets/CameraFeed';

export default function CamerasScreen() {
  const entities = useAllEntities();
  const sheets = useSheets();
  const { update } = useSettings();
  const { bp, contentWidth, pad } = useLayoutMetrics();
  const cameras = useOrderedCameras();
  const [ordering, setOrdering] = useState(false);

  // every feed at once: one per row on phones, two on tablets, three on wall displays (two if there are only a few)
  const perRow = bp === 'phone' ? 1 : bp === 'tablet' ? 2 : cameras.length <= 4 ? 2 : 3;
  const gap = 14;
  const tileW = Math.floor((contentWidth - pad * 2 - gap * (perRow - 1)) / perRow);

  const move = (i: number, d: number) => {
    const order = [...cameras];
    const [id] = order.splice(i, 1);
    order.splice(i + d, 0, id);
    update({ cameraOrder: order });
  };

  return (
    <Screen>
      <PageTitle
        title="Cameras"
        subtitle={`${cameras.length} camera${cameras.length === 1 ? '' : 's'}`}
        right={cameras.length > 1 ? <Button label={ordering ? 'Done' : 'Edit order'} kind={ordering ? 'primary' : 'glass'} icon={ordering ? 'check' : 'tabs'} onPress={() => setOrdering((o) => !o)} /> : undefined}
      />
      {cameras.length === 0 && <T v="caption">No cameras found in Home Assistant.</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {cameras.map((id, i) => {
          const e = entities[id];
          return (
            <Enter key={id} index={i}>
            <Pressable
              disabled={ordering}
              onPress={() => sheets.open({ kind: 'camera', entityId: id })}
              accessibilityLabel={`${nameOf(e, id)} camera`}
              style={{ width: tileW, aspectRatio: 16 / 9, borderRadius: 22, overflow: 'hidden', backgroundColor: '#111' }}>
              <CameraFeed entity={e} refreshMs={3000} />
              <FeedShade />
              <LiveBadge />
              <View style={{ position: 'absolute', left: 14, right: 14, bottom: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T v="heading" media numberOfLines={1} style={{ flex: 1 }}>
                  {nameOf(e, id)}
                </T>
                {ordering ? (
                  <>
                    <IconButton icon={perRow === 1 ? 'chevronUp' : 'chevronLeft'} size={40} onPress={i > 0 ? () => move(i, -1) : undefined} accessibilityLabel={`Move ${nameOf(e, id)} earlier`} />
                    <IconButton icon={perRow === 1 ? 'chevronDown' : 'chevronRight'} size={40} onPress={i < cameras.length - 1 ? () => move(i, 1) : undefined} accessibilityLabel={`Move ${nameOf(e, id)} later`} />
                  </>
                ) : (
                  <IconButton icon="expand" size={40} onPress={() => sheets.open({ kind: 'camera', entityId: id })} accessibilityLabel={`Open ${nameOf(e, id)} full screen`} />
                )}
              </View>
              {ordering && (
                <View style={{ position: 'absolute', top: 12, right: 12, minWidth: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
                  <T v="label" media>{i + 1}</T>
                </View>
              )}
            </Pressable>
            </Enter>
          );
        })}
      </View>
    </Screen>
  );
}
