import { createElement, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LoadingBlock } from '@/components/controls';

/** Web: a plain iframe (works when the app is served from the same origin as Home Assistant). */
export function PanelFrame({ url }: { url: string; injectedJS: string }) {
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  return (
    <View style={{ flex: 1 }}>
      {createElement('iframe', { src: url, onLoad: () => setLoadedUrl(url), style: { border: 0, width: '100%', height: '100%' } })}
      {loadedUrl !== url && <LoadingBlock label="Loading panel…" style={StyleSheet.absoluteFill} />}
    </View>
  );
}
