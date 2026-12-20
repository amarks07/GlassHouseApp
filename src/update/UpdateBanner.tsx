import { usePathname } from 'expo-router';
import { Platform, View } from 'react-native';

import { Button, IconButton, T } from '@/components/controls';
import { Enter } from '@/components/Enter';
import { Glass } from '@/components/Glass';
import { Icon } from '@/components/Icon';
import { RAIL_WIDTH, useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { usePalette } from '@/state/theme';
import { dismissUpdate, installUpdate, useUpdateChecks, useUpdateState } from './useUpdateCheck';

/**
 * A glass pill at the top of the screen when a newer version is out. "Later" hides it until the
 * next version; Settings → About keeps offering the update. Wall hubs (always on) see it within a
 * few hours of a release; phones when they come back to the front.
 */
export function UpdateBanner() {
  useUpdateChecks();
  const { showBanner, latest } = useUpdateState();
  const { isPhone, rail, topInset, insets } = useLayoutMetrics();
  const p = usePalette();
  // Settings → About shows the same offer, so the banner doesn't cover Settings
  const inSettings = usePathname().startsWith('/settings');
  if (!showBanner || !latest || inSettings) return null;

  const web = Platform.OS === 'web';
  const title = web ? 'A new version of Haus Marks is ready' : `Haus Marks ${latest.version} is available`;
  const hint = web ? 'Reload to start using it.' : 'Download and install it over this one. Your settings stay.';

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        top: (isPhone ? topInset : insets.top) + 10,
        left: (rail ? RAIL_WIDTH + insets.left : 0) + 14,
        right: insets.right + 14,
        alignItems: 'center',
      }}>
      <Enter index={0} style={{ width: '100%', maxWidth: 560 }}>
        <Glass elevated radius={24} style={{ padding: 12, paddingLeft: 16 }}>
          <View
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={{ flexDirection: isPhone ? 'column' : 'row', alignItems: isPhone ? 'stretch' : 'center', gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: isPhone ? undefined : 1 }}>
              <Icon name="sparkles" size={22} color={p.icon} />
              <View style={{ flex: 1 }}>
                <T v="body" style={{ fontWeight: '600' }}>{title}</T>
                <T v="caption">{hint}</T>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'flex-end' }}>
              {isPhone ? (
                <Button label="Later" onPress={dismissUpdate} accessibilityHint="Hides this until the next version" />
              ) : (
                <IconButton icon="x" onPress={dismissUpdate} accessibilityLabel="Later" accessibilityHint="Hides this until the next version" />
              )}
              <Button
                kind="primary"
                icon={web ? 'refresh' : 'download'}
                label={web ? 'Reload' : 'Update'}
                onPress={installUpdate}
                accessibilityHint={web ? 'Reloads the app' : 'Opens the download in your browser, then Android installs it'}
              />
            </View>
          </View>
        </Glass>
      </Enter>
    </View>
  );
}
