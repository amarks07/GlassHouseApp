import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';

import { iconForMdi, useHaPanels } from '@/apps/haPanels';
import { IconButton, T } from '@/components/controls';
import { Enter } from '@/components/Enter';
import { Glass } from '@/components/Glass';
import { Icon } from '@/components/Icon';
import { useHass } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { PanelFrame } from '@/sheets/PanelFrame';
import { embeddedPanelUrl, externalAuthScript, panelUrl } from '@/sheets/PanelSheet';

/** A Home Assistant panel or add-on, full page and signed in, with Home Assistant's own sidebar hidden. */
export default function PanelScreen() {
  const { path } = useLocalSearchParams<{ path: string }>();
  const urlPath = decodeURIComponent(String(path ?? ''));
  const { haUrl, token, status } = useHass();
  const { panels } = useHaPanels();
  const { topInset, insets, isPhone } = useLayoutMetrics();
  const panel = panels.find((p) => p.urlPath === urlPath);
  const title = panel?.title ?? urlPath;
  const url = haUrl ? panelUrl(haUrl, `/${urlPath}`) : '';
  const pad = isPhone ? 8 : 12;

  return (
    <View style={{ flex: 1, paddingTop: topInset + pad, paddingRight: pad + insets.right, paddingBottom: pad + insets.bottom, paddingLeft: pad }}>
      <Enter index={0} style={{ flex: 1 }}>
      <Glass radius={24} style={{ flex: 1 }}>
        {status === 'demo' || !haUrl ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 }}>
            <Icon name={iconForMdi(panel?.icon)} size={36} />
            <T v="title">{title}</T>
            <T v="caption" style={{ textAlign: 'center', maxWidth: 420, fontSize: 14 }}>
              When you&apos;re connected to Home Assistant, {title} opens right here, signed in, filling the page like it does in Home Assistant.
            </T>
          </View>
        ) : (
          <>
            <PanelFrame url={embeddedPanelUrl(haUrl, `/${urlPath}`)} injectedJS={externalAuthScript(token, { hideSidebar: true })} />
            <View style={{ position: 'absolute', top: 10, right: 10 }}>
              <IconButton icon="external" size={44} onPress={() => WebBrowser.openBrowserAsync(url)} accessibilityLabel={`Open ${title} in the browser`} />
            </View>
          </>
        )}
      </Glass>
      </Enter>
    </View>
  );
}
