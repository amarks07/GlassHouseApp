import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import type { HassEntity } from 'home-assistant-js-websocket';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { T } from '@/components/controls';
import { useHass } from '@/ha/HomeAssistantProvider';

const demoScenes: Record<string, { colors: [string, string, ...string[]]; locations: [number, number, ...number[]] }> = {
  front: { colors: ['#8fa7bf', '#6c7f8f', '#4a4d48', '#5b5a52', '#3a3a36'], locations: [0, 0.38, 0.39, 0.7, 1] },
  drive: { colors: ['#26314a', '#1b2233', '#2c2a28', '#3d3a35'], locations: [0, 0.45, 0.46, 1] },
  back: { colors: ['#a8c6e0', '#9bb8d0', '#4f7a45', '#3d6136'], locations: [0, 0.3, 0.31, 1] },
  garage: { colors: ['#5a5550', '#47433f', '#2f2c29'], locations: [0, 0.6, 1] },
};

function LiveVideo({ url, style, contentFit }: { url: string; style?: StyleProp<ViewStyle>; contentFit: 'cover' | 'contain' }) {
  const player = useVideoPlayer(url, (p) => {
    p.muted = true;
    p.loop = false;
    p.play();
  });
  return <VideoView player={player} style={style} contentFit={contentFit} nativeControls={false} />;
}

/**
 * Camera image: live HLS when `live`, otherwise a snapshot refreshed every
 * `refreshMs`. Demo cameras render a painted placeholder scene.
 */
export function CameraFeed({
  entity,
  live,
  refreshMs = 10000,
  contentFit = 'cover',
  style,
}: {
  entity: HassEntity | undefined;
  live?: boolean;
  refreshMs?: number;
  contentFit?: 'cover' | 'contain';
  style?: StyleProp<ViewStyle>;
}) {
  const { status, cameraSnapshotUrl, getCameraStream } = useHass();
  const [tick, setTick] = useState(0);
  const [streamState, setStreamState] = useState<{ id: string; url: string | null } | null>(null);
  const stream = streamState && streamState.id === entity?.entity_id ? streamState.url : null;

  useEffect(() => {
    if (status === 'demo' || live) return;
    const t = setInterval(() => setTick((n) => n + 1), refreshMs);
    return () => clearInterval(t);
  }, [status, live, refreshMs]);

  useEffect(() => {
    let cancelled = false;
    const id = entity?.entity_id;
    if (live && id && status === 'connected') getCameraStream(id).then((url) => !cancelled && setStreamState({ id, url }));
    return () => {
      cancelled = true;
    };
  }, [live, entity?.entity_id, status, getCameraStream]);

  if (status === 'demo' || !entity) {
    const scene = demoScenes[(entity?.attributes.demo_scene as string) ?? 'front'] ?? demoScenes.front;
    return <LinearGradient colors={scene.colors} locations={scene.locations} style={[StyleSheet.absoluteFill, style]} />;
  }

  if (live && stream) return <LiveVideo url={stream} style={[StyleSheet.absoluteFill, style]} contentFit={contentFit} />;

  const snap = cameraSnapshotUrl(entity);
  if (!snap) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.offline, style]}>
        <T v="caption">Camera unavailable</T>
      </View>
    );
  }
  return (
    <Image
      source={{ uri: `${snap}&t=${tick}` }}
      style={[StyleSheet.absoluteFill, style as object]}
      contentFit={contentFit}
      transition={250}
      placeholderContentFit="cover"
      recyclingKey={entity.entity_id}
    />
  );
}

export function LiveBadge() {
  return (
    <View style={styles.live}>
      <View style={styles.liveDot} />
      <T v="label" style={{ fontSize: 10.5, letterSpacing: 0.8 }}>LIVE</T>
    </View>
  );
}

export function FeedShade() {
  return (
    <LinearGradient
      pointerEvents="none"
      colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.6)']}
      locations={[0.45, 1]}
      style={StyleSheet.absoluteFill}
    />
  );
}

const styles = StyleSheet.create({
  offline: { backgroundColor: '#1d1f26', alignItems: 'center', justifyContent: 'center' },
  live: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#ff3b30' },
});
