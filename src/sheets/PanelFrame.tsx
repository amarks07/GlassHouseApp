import { WebView } from 'react-native-webview';

/** Native: WebView that signs into Home Assistant through its external-auth bridge. */
export function PanelFrame({ url, injectedJS }: { url: string; injectedJS: string }) {
  return (
    <WebView
      source={{ uri: url }}
      injectedJavaScriptBeforeContentLoaded={injectedJS}
      style={{ flex: 1, backgroundColor: 'transparent' }}
      allowsFullscreenVideo
      mediaPlaybackRequiresUserAction={false}
      originWhitelist={['*']}
    />
  );
}
