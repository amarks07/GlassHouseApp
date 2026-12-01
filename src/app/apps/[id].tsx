import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { AppFrame } from '@/apps/AppFrame';
import { T } from '@/components/controls';
import { Enter } from '@/components/Enter';
import { Glass } from '@/components/Glass';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSettings } from '@/state/settings';

/** An installed external app, full page. */
export default function AppScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings } = useSettings();
  const { topInset, insets, isPhone, height } = useLayoutMetrics();
  const app = settings.externalApps.find((a) => a.manifest.id === decodeURIComponent(String(id ?? '')));
  const pad = isPhone ? 8 : 12;

  return (
    <View style={{ flex: 1, paddingTop: topInset + pad, paddingRight: pad + insets.right, paddingBottom: (isPhone ? 90 : pad) + insets.bottom, paddingLeft: pad, minHeight: height }}>
      <Enter index={0} style={{ flex: 1 }}>
      <Glass radius={24} style={{ flex: 1 }}>
        {app ? (
          <AppFrame app={app} mode="tab" url={app.manifest.entry} />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
            <T v="title">App not installed</T>
            <T v="caption">It may have been removed in Settings → Apps.</T>
          </View>
        )}
      </Glass>
      </Enter>
    </View>
  );
}
