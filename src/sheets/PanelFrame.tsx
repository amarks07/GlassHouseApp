import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { LoadingBlock } from '@/components/controls';

/** Native: WebView that signs into Home Assistant through its external-auth bridge. */
export function PanelFrame({ url, injectedJS }: { url: string; injectedJS: string }) {
  const [loading, setLoading] = useState(true);
  return (
    <View style={{ flex: 1 }}>
      <WebView
        source={{ uri: url }}
        injectedJavaScriptBeforeContentLoaded={injectedJS}
        style={{ flex: 1, backgroundColor: 'transparent' }}
        allowsFullscreenVideo
        mediaPlaybackRequiresUserAction={false}
        originWhitelist={['*']}
        onLoadStart={() => setLoading(true)}
        onLoadEnd={() => setLoading(false)}
      />
      {loading && <LoadingBlock label="Loading panel…" style={StyleSheet.absoluteFill} />}
    </View>
  );
}
