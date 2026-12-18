import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import type { HassEntity } from 'home-assistant-js-websocket';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Spinner, T } from '@/components/controls';
import { useHass } from '@/ha/HomeAssistantProvider';
import { useSettings } from '@/state/settings';
import { cameraInfos } from '@/ha/cameras';
import { retryDelay, streamEntityFor } from './cameraStreams';
import { useFeedVisible } from './feedVisibility';

const demoScenes: Record<
  string,
  {
    colors: [string, string, ...string[]];
    locations: [number, number, ...number[]];
  }
> = {
  front: {
    colors: ['#8fa7bf', '#6c7f8f', '#4a4d48', '#5b5a52', '#3a3a36'],
    locations: [0, 0.38, 0.39, 0.7, 1],
  },
  drive: {
    colors: ['#26314a', '#1b2233', '#2c2a28', '#3d3a35'],
    locations: [0, 0.45, 0.46, 1],
  },
  back: {
    colors: ['#a8c6e0', '#9bb8d0', '#4f7a45', '#3d6136'],
    locations: [0, 0.3, 0.31, 1],
  },
  garage: { colors: ['#5a5550', '#47433f', '#2f2c29'], locations: [0, 0.6, 1] },
};

function LiveVideo({
  url,
  style,
  contentFit,
  onPlaying,
  onFailed,
  audio,
}: {
  audio?: boolean;
  url: string;
  style?: StyleProp<ViewStyle>;
  contentFit: 'cover' | 'contain';
  onPlaying: (playing: boolean) => void;
  onFailed: () => void;
}) {
  const player = useVideoPlayer(url, (p) => {
    p.muted = true;
    p.loop = false;
    p.play();
  });
  const [playing, setPlaying] = useState(false);
  // the camera's microphone: off unless the viewer turns sound on
  useEffect(() => {
    setMuted(player, !audio);
  }, [player, audio]);
  useEffect(() => {
    const status = player.addListener('statusChange', ({ status: st }) => {
      if (st === 'readyToPlay') {
        player.play();
        // some Android players never report playingChange for live HLS: ready means frames
        setPlaying(true);
        onPlaying(true);
      }
      if (st === 'error') onFailed();
    });
    // a live stream never really ends: if it does, the stream dropped
    const ended = player.addListener('playToEnd', () => onFailed());
    const moving = player.addListener('playingChange', ({ isPlaying }) => {
      setPlaying(isPlaying);
      onPlaying(isPlaying);
    });
    return () => {
      status.remove();
      ended.remove();
      moving.remove();
    };
  }, [player, onPlaying, onFailed]);
  // hidden until the first frame plays, so the snapshot underneath shows instead of black
  return <VideoView player={player} style={[style, { width: '100%', height: '100%', opacity: playing ? 1 : 0 }]} contentFit={contentFit} nativeControls={false} />;
}

/** Spinner over a camera image while the first frame loads. */
function FeedSpinner({ label }: { label?: string }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: 8 }]}>
      <Spinner color="#fff" />
      {label ? (
        <T v="caption" media>
          {label}
        </T>
      ) : null}
    </View>
  );
}

/**
 * Camera image. `live` plays the camera's full-resolution stream (the full-screen view);
 * `live="auto"` plays its light sub stream when "Live camera tiles" is on (tiles). Until the
 * video's first frame — and whenever live is off — a snapshot refreshed every `refreshMs`
 * shows. Nothing streams or refreshes while the feed can't be seen (useFeedVisible).
 * Demo cameras render a painted placeholder scene.
 */
export function CameraFeed({
  entity,
  live,
  refreshMs = 10000,
  contentFit = 'cover',
  style,
  badge,
  onLiveChange,
  audio,
}: {
  /** play the camera's sound (live view only) */
  audio?: boolean;
  entity: HassEntity | undefined;
  /** show the LIVE badge in the corner — only while live video is actually playing */
  badge?: boolean;
  /** told whether live video is playing (for a LIVE badge drawn elsewhere) */
  onLiveChange?: (live: boolean) => void;
  live?: boolean | 'auto';
  refreshMs?: number;
  contentFit?: 'cover' | 'contain';
  style?: StyleProp<ViewStyle>;
}) {
  const { status, store, cameraSnapshotUrl, getCameraStream } = useHass();
  const { settings } = useSettings();
  const visible = useFeedVisible();
  const [tick, setTick] = useState(0);
  const [streamState, setStreamState] = useState<{
    key: string;
    url: string | null;
  } | null>(null);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [failures, setFailures] = useState(0);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  // which snapshot URL has finished loading (spinner until the first frame shows)
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  const id = entity?.entity_id;
  const wantLive = live === true || (live === 'auto' && settings.liveCameras !== false);
  const liveNow = wantLive && visible && status === 'connected' && !!id;
  const streamId = id ? streamEntityFor(id, cameraInfos(store.getAll(), store.entityDevice), live === true ? 'clear' : 'fluent') : '';
  const key = `${streamId}#${failures}`;
  const stream = liveNow && streamState?.key === key ? streamState.url : null;
  const playing = !!stream && playingKey === key;

  // snapshots: refresh while visible and not covered by playing video
  useEffect(() => {
    if (status === 'demo' || !visible || playing) return;
    const t = setInterval(() => setTick((n) => n + 1), refreshMs);
    return () => clearInterval(t);
  }, [status, visible, playing, refreshMs]);

  useEffect(() => {
    if (!liveNow) return;
    let cancelled = false;
    getCameraStream(streamId).then((url) => {
      if (cancelled) return;
      setStreamState({ key, url });
      // Home Assistant couldn't start a stream (yet): keep the snapshot and ask again
      if (!url) setFailedKey(key);
    });
    return () => {
      cancelled = true;
    };
  }, [liveNow, streamId, key, getCameraStream]);

  // a stream that fails or drops is asked for again, backing off
  useEffect(() => {
    if (failedKey !== key) return;
    const t = setTimeout(() => setFailures((n) => n + 1), retryDelay(failures));
    return () => clearTimeout(t);
  }, [failedKey, key, failures]);
  const onFailed = useCallback(() => setFailedKey(key), [key]);
  useEffect(() => {
    onLiveChange?.(playing);
  }, [playing, onLiveChange]);
  const onPlaying = useCallback((p: boolean) => setPlayingKey(p ? key : null), [key]);

  if (status === 'demo' || !entity) {
    const scene = demoScenes[(entity?.attributes.demo_scene as string) ?? 'front'] ?? demoScenes.front;
    return <LinearGradient colors={scene.colors} locations={scene.locations} style={[StyleSheet.absoluteFill, style]} />;
  }

  const snap = cameraSnapshotUrl(entity);
  const waitingForStream = live === true && liveNow && !playing && streamState?.key !== key;
  if (!snap && !stream) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.offline, style]}>
        <T v="caption" media>
          Camera unavailable
        </T>
      </View>
    );
  }
  return (
    <>
      {snap ? (
        <Image
          source={{ uri: `${snap}&t=${tick}` }}
          style={[StyleSheet.absoluteFill, style as object]}
          contentFit={contentFit}
          transition={250}
          placeholderContentFit="cover"
          recyclingKey={entity.entity_id}
          onLoad={() => setLoadedFor(entity.entity_id)}
        />
      ) : null}
      {stream ? <LiveVideo key={key} url={stream} audio={audio} style={[StyleSheet.absoluteFill, style]} contentFit={contentFit} onPlaying={onPlaying} onFailed={onFailed} /> : null}
      {badge && playing ? <LiveBadge /> : null}
      {!playing && (loadedFor !== entity.entity_id || waitingForStream) && <FeedSpinner label={waitingForStream ? 'Starting live view…' : undefined} />}
    </>
  );
}

/** "LIVE" pill: pinned to a feed's top-left corner, or `inline` to sit in a layout. */
export function LiveBadge({ inline }: { inline?: boolean } = {}) {
  return (
    <View
      style={[
        styles.live,
        inline && {
          position: 'relative',
          top: 0,
          left: 0,
          alignSelf: 'flex-start',
        },
      ]}>
      <View style={styles.liveDot} />
      <T v="label" media style={{ fontSize: 10.5, letterSpacing: 0.8 }}>
        LIVE
      </T>
    </View>
  );
}

/** (outside the component: the player is an external object, not React state) */
function setMuted(player: { muted: boolean }, muted: boolean) {
  player.muted = muted;
}

export function FeedShade() {
  return <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.6)']} locations={[0.45, 1]} style={StyleSheet.absoluteFill} />;
}

const styles = StyleSheet.create({
  offline: {
    backgroundColor: '#1d1f26',
    alignItems: 'center',
    justifyContent: 'center',
  },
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
