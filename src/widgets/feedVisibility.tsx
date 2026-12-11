import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

/**
 * Whether camera feeds can be seen right now. Live video stops (and snapshots stop
 * refreshing) on pages beside the current one, behind the screensaver, and while the app is
 * in the background. Nested providers can only narrow it.
 */
const FeedVisibleContext = createContext(true);

export function FeedVisible({ visible, children }: { visible: boolean; children: ReactNode }) {
  const parent = useContext(FeedVisibleContext);
  return <FeedVisibleContext.Provider value={parent && visible}>{children}</FeedVisibleContext.Provider>;
}

export function useFeedVisible(): boolean {
  return useContext(FeedVisibleContext);
}

/** True while the app is in the foreground. */
export function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s !== 'background'));
    return () => sub.remove();
  }, []);
  return active;
}
