import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { LoadingBlock } from '@/components/controls';

/** Native: WebView that signs into Home Assistant through its external-auth bridge. */
export function PanelFrame({ url, injectedJS }: { url: string; injectedJS: string }) {
  const ref = useRef<WebView<object>>(null);
  const [loading, setLoading] = useState(true);
  // the access token changes every 30 minutes: give an open panel the new one, for when it reconnects
  useEffect(() => {
    ref.current?.injectJavaScript(injectedJS);
  }, [injectedJS]);
  return (
    <View style={{ flex: 1 }}>
      <WebView
        ref={ref}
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
