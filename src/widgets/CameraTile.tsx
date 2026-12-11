import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { IconButton, T } from '@/components/controls';
import { nameOf } from '@/ha/format';
import { useEntity } from '@/ha/HomeAssistantProvider';
import { useSheets } from '@/sheets/context';
import { CameraFeed, FeedShade, LiveBadge } from './CameraFeed';
import { TilePlaceholder, TileShell, useTileStatus, type WidgetProps } from './TileShell';

function useClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function CameraTile({ config, w, h, editing }: WidgetProps) {
  const e = useEntity(config.entityId);
  const sheets = useSheets();
  const now = useClock();
  const status = useTileStatus([config.entityId]);
  const big = w >= 3 && h >= 2;
  const open = () => config.entityId && sheets.open({ kind: 'camera', entityId: config.entityId });
  const name = config.title ?? nameOf(e, config.entityId);
  if (status !== 'ok') return <TilePlaceholder status={status} title={config.title ?? 'camera'} entityId={config.entityId} editing={editing} w={w} h={h} />;

  return (
    <TileShell flush editing={editing} onPress={open} onLongPress={open} accessibilityLabel={`${name} camera`}>
      <CameraFeed entity={e} live="auto" refreshMs={big ? 3000 : 10000} />
      <FeedShade />
      <LiveBadge />
      <View style={{ position: 'absolute', left: 14, bottom: 12, right: big ? 170 : 14 }}>
        <T v="body" media numberOfLines={1}>{name}</T>
        <T v="caption" media>{now.toLocaleTimeString()}</T>
      </View>
      {big && (
        <View style={{ position: 'absolute', right: 12, bottom: 12, flexDirection: 'row', gap: 8 }}>
          <IconButton icon="expand" size={40} onPress={open} tint="rgba(255,255,255,0.22)" color="#fff" accessibilityLabel="Fullscreen" />
        </View>
      )}
    </TileShell>
  );
}
