import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, IconButton, T } from '@/components/controls';
import { Icon, type IconName } from '@/components/Icon';
import { relativeTime } from '@/ha/format';
import { useHass } from '@/ha/HomeAssistantProvider';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { dismissNotification, markNotificationsSeen, useAttention } from './seen';

export function AlertSheet({ title, message, icon, color, autoCloseSec, onClose }: { title: string; message?: string; icon?: string; color?: string; autoCloseSec?: number; onClose: () => void }) {
  const [left, setLeft] = useState(autoCloseSec ?? 0);
  useEffect(() => {
    if (!autoCloseSec) return;
    const t = setInterval(() => setLeft((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(t);
  }, [autoCloseSec]);
  return (
    <View style={{ alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: color ?? colors.blue, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={(icon as IconName) ?? 'bell'} size={34} color="#fff" />
      </View>
      <T v="title" style={{ textAlign: 'center' }}>{title}</T>
      {message ? <T v="body" style={{ textAlign: 'center', opacity: 0.8 }}>{message}</T> : null}
      <Button label={autoCloseSec ? `OK · closes in ${left}s` : 'OK'} kind="primary" onPress={onClose} style={{ alignSelf: 'stretch', justifyContent: 'center', marginTop: 6 }} />
    </View>
  );
}

/** Home Assistant notifications. Opening this marks them all as seen. */
export function NotificationsSheet({ onClose }: { onClose: () => void }) {
  const { notifications } = useAttention();
  const { callService, status } = useHass();
  const p = usePalette();
  useEffect(() => {
    markNotificationsSeen();
  }, [notifications.length]);

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <T v="title" style={{ flex: 1 }}>Notifications</T>
        <IconButton icon="x" size={38} onPress={onClose} accessibilityLabel="Close" />
      </View>
      {notifications.length === 0 && <T v="caption" style={{ fontSize: 14 }}>You&apos;re all caught up.</T>}
      {notifications.map((n) => (
        <View key={n.id} style={{ flexDirection: 'row', gap: 12, padding: 14, borderRadius: 18, backgroundColor: p.surfaceSoft }}>
          <Icon name="bell" size={20} color={p.iconDim} />
          <View style={{ flex: 1, gap: 2 }}>
            {n.title ? <T v="body">{n.title}</T> : null}
            <T v="caption" style={{ fontSize: 14 }}>{n.message}</T>
            <T v="caption">{relativeTime(n.createdAt)}</T>
          </View>
          <IconButton icon="x" size={34} onPress={() => dismissNotification(n.id, callService, status === 'demo')} accessibilityLabel={`Dismiss ${n.title ?? 'notification'}`} />
        </View>
      ))}
    </View>
  );
}
