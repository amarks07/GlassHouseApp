import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';

import { IconButton, T } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { useHass } from '@/ha/HomeAssistantProvider';
import { colors } from '@/theme';
import { PanelFrame } from './PanelFrame';

/**
 * Hands the long-lived token to the Home Assistant frontend through its
 * "external auth" bridge (the same mechanism the official companion apps use),
 * so panels and add-ons open already signed in.
 */
export function externalAuthScript(token: string, opts: { hideSidebar?: boolean } = {}) {
  const t = JSON.stringify(token);
  // full-page tabs hide Home Assistant's own sidebar so the panel feels native to Glass House
  const sidebar = opts.hideSidebar ? `try { localStorage.setItem('dockedSidebar', '"always_hidden"'); } catch (e) {}` : '';
  return `
    ${sidebar}
    window.externalApp = {
      getExternalAuth: function (payload) {
        var p = JSON.parse(payload);
        setTimeout(function () { window[p.callback](true, { access_token: ${t}, expires_in: 1800 }); }, 0);
      },
      revokeExternalAuth: function (payload) {
        var p = JSON.parse(payload);
        setTimeout(function () { window[p.callback](true); }, 0);
      },
      externalBus: function () {}
    };
    true;
  `;
}

export function panelUrl(haUrl: string, path: string) {
  if (/^https?:\/\//.test(path)) return path;
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${haUrl}${p}${p.includes('?') ? '&' : '?'}external_auth=1`;
}

export function PanelSheet({
  title,
  path,
  color,
  icon,
  onClose,
}: {
  title: string;
  path: string;
  color?: string;
  icon?: string;
  onClose: () => void;
}) {
  const { haUrl, token, status } = useHass();
  const url = haUrl ? panelUrl(haUrl, path) : '';

  let body;
  if (status === 'demo' || !haUrl) {
    body = (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 }}>
        <Icon name="external" size={32} />
        <T v="body">Connect Home Assistant to open panels</T>
        <T v="caption" style={{ textAlign: 'center' }}>
          This tile opens {path} from your Home Assistant server in a window like this one. Add your server in Settings → Home Assistant.
        </T>
      </View>
    );
  } else {
    body = <PanelFrame url={url} injectedJS={externalAuthScript(token)} />;
  }

  return (
    <View style={{ flex: 1, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: color ?? colors.blue, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon ?? 'external'} size={20} />
        </View>
        <View style={{ flex: 1 }}>
          <T v="heading" numberOfLines={1}>{title}</T>
          <T v="caption" numberOfLines={1}>{path}</T>
        </View>
        {!!url && status !== 'demo' && <IconButton icon="external" size={38} onPress={() => WebBrowser.openBrowserAsync(url)} accessibilityLabel="Open in browser" />}
        <IconButton icon="x" size={38} onPress={onClose} accessibilityLabel="Close" />
      </View>
      <View style={{ flex: 1, borderRadius: 18, overflow: 'hidden', backgroundColor: 'rgba(18,20,28,0.86)' }}>{body}</View>
    </View>
  );
}
