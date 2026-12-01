import { View } from 'react-native';

import { AppFrame } from '@/apps/AppFrame';
import { T } from '@/components/controls';
import { useSettings } from '@/state/settings';
import { TileShell, type WidgetProps } from './TileShell';

/** A widget page from an installed Glass House app, live on the dashboard. */
export function ExternalAppTile({ config, w, h, editing }: WidgetProps) {
  const { settings } = useSettings();
  const app = settings.externalApps.find((a) => a.manifest.id === config.appId);
  if (!app?.manifest.widget) {
    return (
      <TileShell editing={editing}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <T v="label">{config.title ?? 'App widget'}</T>
          <T v="caption" style={{ textAlign: 'center' }}>This app isn&apos;t installed anymore.</T>
        </View>
      </TileShell>
    );
  }
  return (
    <TileShell editing={editing} flush>
      {/* while editing, the grid's overlay sits on top so the tile can be dragged */}
      <View style={{ flex: 1 }} pointerEvents={editing ? 'none' : 'auto'}>
        <AppFrame app={app} mode="widget" url={app.manifest.widget.url} size={{ w, h }} />
      </View>
    </TileShell>
  );
}
