import { createElement } from 'react';

/** Web: a plain iframe (works when the app is served from the same origin as Home Assistant). */
export function PanelFrame({ url }: { url: string; injectedJS: string }) {
  return createElement('iframe', { src: url, style: { border: 0, width: '100%', height: '100%' } });
}
