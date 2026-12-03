import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';

import { slideOrder } from '@/slideshow/sources';
import { aerialUrlForPlatform, type AerialVideo } from './feed';

const native = Platform.OS !== 'web';

/** One video: loads, fades in when it can play, reports when it ends or fails. */
function AerialLayer({
  video,
  cache,
  onShown,
  onEnded,
  onFailed,
}: {
  video: AerialVideo;
  cache: boolean;
  onShown: () => void;
  onEnded: () => void;
  onFailed: () => void;
}) {
  const [opacity] = useState(() => new Animated.Value(0));
  const player = useVideoPlayer({ uri: aerialUrlForPlatform(video.url, Platform.OS), useCaching: cache }, (p) => {
    p.muted = true;
    p.loop = false;
    p.play();
  });
  const shown = useRef(false);
  // latest callbacks without re-subscribing
  const cb = useRef({ onShown, onEnded, onFailed });
  useEffect(() => {
    cb.current = { onShown, onEnded, onFailed };
  });

  useEffect(() => {
    const fadeIn = () => {
      // start playing once it can (calling play() during setup is too early on some platforms)
      if (!player.playing) player.play();
      if (shown.current) return;
      shown.current = true;
      Animated.timing(opacity, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.quad), useNativeDriver: native }).start(() => cb.current.onShown());
    };
    const status = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') fadeIn();
      if (status === 'error') cb.current.onFailed();
    });
    const end = player.addListener('playToEnd', () => cb.current.onEnded());
    if (player.status === 'readyToPlay') fadeIn();
    // belt and braces: nudge playback if it hasn't started (never fades in before it's ready)
    const kick = setTimeout(() => {
      if (player.status === 'readyToPlay') fadeIn();
      else if (player.status !== 'error' && !player.playing) player.play();
    }, 4000);
    return () => {
      clearTimeout(kick);
      status.remove();
      end.remove();
    };
  }, [player, opacity]);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity }]} accessible={false} importantForAccessibility="no-hide-descendants">
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
    </Animated.View>
  );
}

/**
 * Apple-style Aerial videos, one after another with a slow cross-fade. The next video only
 * fades in once it can play, so a slow connection shows the last frame instead of black.
 */
export function AerialPlayer({ videos, cache, onVideo }: { videos: AerialVideo[]; cache: boolean; onVideo?: (v: AerialVideo) => void }) {
  const [seed] = useState(() => Math.floor(Math.random() * 1e9));
  const order = useMemo(() => slideOrder(videos.length, true, seed), [videos.length, seed]);
  const [layers, setLayers] = useState<{ id: number; video: AerialVideo }[]>(() => (order.length ? [{ id: 0, video: videos[order[0]] }] : []));
  const pos = useRef(0);
  const failures = useRef(0);

  // the next video mounts underneath and only fades in once it can play
  const next = useCallback(() => {
    if (!order.length) return;
    pos.current += 1;
    const id = pos.current;
    const video = videos[order[id % order.length]];
    setLayers((ls) => [...ls.slice(-1), { id, video }]);
  }, [order, videos]);
  const shown = (id: number, video: AerialVideo) => {
    failures.current = 0;
    setLayers((ls) => ls.filter((l) => l.id >= id));
    onVideo?.(video);
  };
  const failed = (id: number) => {
    failures.current += 1;
    setLayers((ls) => ls.filter((l) => l.id !== id));
    if (failures.current < Math.min(order.length, 6)) next();
  };

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', overflow: 'hidden' }]} pointerEvents="none">
      {layers.map((l) => (
        <AerialLayer key={l.id} video={l.video} cache={cache} onShown={() => shown(l.id, l.video)} onEnded={next} onFailed={() => failed(l.id)} />
      ))}
    </View>
  );
}
