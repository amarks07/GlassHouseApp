import { View } from 'react-native';

import { IconButton, T } from '@/components/controls';
import { useSheets } from '@/sheets/context';
import { colors } from '@/theme';
import { useAttention } from './seen';

/** Bell with an unread badge; opens Home Assistant's notifications. */
export function NotificationBell() {
  const { notifications, unseenNotifications } = useAttention();
  const sheets = useSheets();
  const unread = unseenNotifications.length;
  if (notifications.length === 0) return null;
  return (
    <View>
      <IconButton
        icon="bell"
        onPress={() => sheets.open({ kind: 'notifications' })}
        accessibilityLabel={unread ? `Notifications, ${unread} unread` : `Notifications, ${notifications.length}`}
      />
      {unread > 0 && (
        <View pointerEvents="none" style={{ position: 'absolute', top: -2, right: -2, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' }}>
          <T v="caption" style={{ color: '#fff', fontWeight: '700', fontSize: 11 }} maxFontSizeMultiplier={1.2}>
            {unread > 9 ? '9+' : String(unread)}
          </T>
        </View>
      )}
    </View>
  );
}
