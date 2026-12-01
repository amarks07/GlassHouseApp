import * as WebBrowser from 'expo-web-browser';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { LoadingBlock } from '@/components/controls';
import { useAppBridge } from './bridge';
import type { AppMode, InstalledApp } from './manifest';

const originOf = (u: string) => {
  try {
    return new URL(u).origin;
  } catch {
    return '';
  }
};

/** Native: the app runs in a WebView; messages go through window.ReactNativeWebView / __glassHouseReceive. */
export function AppFrame({ app, mode, url, size, onClose }: { app: InstalledApp; mode: AppMode; url: string; size?: { w: number; h: number }; onClose?: () => void }) {
  const ref = useRef<WebView<object>>(null);
  const [loading, setLoading] = useState(true);
  const post = useCallback((msg: unknown) => {
    ref.current?.injectJavaScript(`window.__glassHouseReceive && window.__glassHouseReceive(${JSON.stringify(msg)}); true;`);
  }, []);
  const handle = useAppBridge(app, mode, size, post, onClose);
  const origin = originOf(url);

  return (
    <View style={{ flex: 1 }}>
      <WebView
        ref={ref}
        source={{ uri: url }}
        style={{ flex: 1, backgroundColor: 'transparent' }}
        originWhitelist={['http://*', 'https://*']}
        onMessage={(e: WebViewMessageEvent) => handle(e.nativeEvent.data)}
        onLoadStart={() => setLoading(true)}
        onLoadEnd={() => setLoading(false)}
        // the app stays on its own site; links elsewhere open in the browser
        onShouldStartLoadWithRequest={(r: { url: string }) => {
          if (originOf(r.url) === origin || r.url === 'about:blank') return true;
          WebBrowser.openBrowserAsync(r.url).catch(() => {});
          return false;
        }}
      />
      {loading && <LoadingBlock label={mode === 'widget' ? undefined : `Opening ${app.manifest.name}…`} style={StyleSheet.absoluteFill} />}
    </View>
  );
}
