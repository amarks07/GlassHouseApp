import { View } from 'react-native';

import { IconButton, T } from '@/components/controls';
import { useSettings } from '@/state/settings';
import { AppFrame } from './AppFrame';

/** An external app opened as a popup window. */
export function AppSheet({ appId, onClose }: { appId: string; onClose: () => void }) {
  const { settings } = useSettings();
  const app = settings.externalApps.find((a) => a.manifest.id === appId);
  return (
    <View style={{ flex: 1, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <T v="heading" style={{ flex: 1 }} numberOfLines={1}>{app?.manifest.name ?? 'App'}</T>
        <IconButton icon="x" size={44} onPress={onClose} accessibilityLabel="Close app" />
      </View>
      <View style={{ flex: 1, borderRadius: 18, overflow: 'hidden' }}>
        {app ? <AppFrame app={app} mode="popup" url={app.manifest.entry} onClose={onClose} /> : <T v="caption">This app isn&apos;t installed anymore.</T>}
      </View>
    </View>
  );
}
