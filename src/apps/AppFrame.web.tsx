import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LoadingBlock } from '@/components/controls';
import { usePalette } from '@/state/theme';
import { useAppBridge } from './bridge';
import type { AppMode, InstalledApp } from './manifest';

/** Web: the app runs in a sandboxed iframe and talks over postMessage (origin-checked both ways). */
export function AppFrame({ app, mode, url, size, onClose }: { app: InstalledApp; mode: AppMode; url: string; size?: { w: number; h: number }; onClose?: () => void }) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const origin = new URL(url, typeof window !== 'undefined' ? window.location.href : undefined).origin;
  const post = useCallback((msg: unknown) => frame.current?.contentWindow?.postMessage(msg, origin), [origin]);
  const handle = useAppBridge(app, mode, size, post, onClose);
  // matching color-scheme on both sides keeps the frame transparent (browsers paint it opaque on a mismatch)
  const scheme = usePalette().scheme;

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== origin) return;
      handle(e.data);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [handle, origin]);

  return (
    <View style={{ flex: 1 }}>
      {createElement('iframe', {
        ref: frame,
        src: url,
        title: app.manifest.name,
        sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups',
        onLoad: () => setLoadedUrl(url),
        style: { border: 0, width: '100%', height: '100%', background: 'transparent', colorScheme: scheme },
      })}
      {loadedUrl !== url && <LoadingBlock label={mode === 'widget' ? undefined : `Opening ${app.manifest.name}…`} style={StyleSheet.absoluteFill} />}
    </View>
  );
}
