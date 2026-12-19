import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import { routeFor } from './push';

// alerts that arrive while the app is open still show as a banner
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/** Tapping a Haus Marks push notification opens what it links to (a camera's live view). */
export function NotificationLinks() {
  const router = useRouter();
  useEffect(() => {
    const go = (r: Notifications.NotificationResponse | null | undefined) => {
      const route = routeFor(r?.notification.request.content.data?.url);
      if (route) router.push(route as never);
    };
    // opened from a notification while the app was closed
    Notifications.getLastNotificationResponseAsync()
      .then((r) => {
        go(r);
        if (r) Notifications.clearLastNotificationResponseAsync?.().catch(() => {});
      })
      .catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(go);
    return () => sub.remove();
  }, [router]);
  return null;
}
