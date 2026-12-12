import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, BackHandler, Platform, Pressable, StyleSheet, View } from 'react-native';

import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { Button, T } from './controls';
import { Glass } from './Glass';
import { Icon, type IconName } from './Icon';

export interface ConfirmOptions {
  title: string;
  message?: string;
  /** the button that goes ahead, e.g. "Delete dashboard" */
  confirmLabel?: string;
  cancelLabel?: string;
  /** red button and a trash icon (default true: this is for destructive actions) */
  destructive?: boolean;
  icon?: IconName;
}

type Ask = (o: ConfirmOptions) => Promise<boolean>;
const ConfirmContext = createContext<Ask | null>(null);

/**
 * Ask before anything is deleted or reset:
 *   const confirm = useConfirm();
 *   if (await confirm({ title: 'Delete "Kitchen"?', confirmLabel: 'Delete' })) remove();
 * Rendered in-tree (not a native Modal) so it keeps the glass blur, above any popup.
 */
export function useConfirm(): Ask {
  const ask = useContext(ConfirmContext);
  if (!ask) throw new Error('useConfirm must be used inside ConfirmProvider');
  return ask;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const [anim] = useState(() => new Animated.Value(0));
  const { isPhone, insets } = useLayoutMetrics();
  const p = usePalette();

  const ask = useCallback<Ask>(
    (o) =>
      new Promise<boolean>((resolve) => {
        resolver.current?.(false);
        resolver.current = resolve;
        setReq(o);
        anim.setValue(0);
        Animated.spring(anim, { toValue: 1, useNativeDriver: Platform.OS !== 'web', bounciness: 4, speed: 18 }).start();
      }),
    [anim],
  );

  const answer = useCallback(
    (ok: boolean) => {
      resolver.current?.(ok);
      resolver.current = null;
      Animated.timing(anim, { toValue: 0, duration: 150, useNativeDriver: Platform.OS !== 'web' }).start(() => setReq(null));
    },
    [anim],
  );

  // Back (Android) and Escape (keyboards) cancel
  useEffect(() => {
    if (!req) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      answer(false);
      return true;
    });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && answer(false);
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.addEventListener('keydown', onKey, true);
    return () => {
      sub.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') document.removeEventListener('keydown', onKey, true);
    };
  }, [req, answer]);

  const destructive = req?.destructive !== false;
  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {req && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 100 }]} accessibilityViewIsModal>
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: anim }]}>
            <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: p.overlay }]} onPress={() => answer(false)} accessibilityRole="button" accessibilityLabel="Cancel" />
          </Animated.View>
          <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: isPhone ? 'flex-end' : 'center', padding: 16, paddingBottom: (isPhone ? 16 : 0) + insets.bottom }]}>
            <Animated.View
              accessibilityRole="alert"
              style={{
                width: '100%',
                maxWidth: 420,
                opacity: anim,
                transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }, { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }],
              }}>
              <Glass elevated radius={28} style={{ padding: 22, alignItems: 'center' }}>
                <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: destructive ? colors.red : colors.blueStrong, marginBottom: 14 }}>
                  <Icon name={req.icon ?? (destructive ? 'trash' : 'bell')} size={26} color="#fff" />
                </View>
                <T v="title" style={{ textAlign: 'center' }}>{req.title}</T>
                {req.message ? <T v="caption" style={{ textAlign: 'center', marginTop: 8, fontSize: 14, lineHeight: 20 }}>{req.message}</T> : null}
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 20, alignSelf: 'stretch' }}>
                  <Button label={req.cancelLabel ?? 'Cancel'} onPress={() => answer(false)} style={{ flex: 1 }} />
                  <Button label={req.confirmLabel ?? 'Delete'} kind={destructive ? 'danger' : 'primary'} onPress={() => answer(true)} style={{ flex: 1 }} />
                </View>
              </Glass>
            </Animated.View>
          </View>
        </View>
      )}
    </ConfirmContext.Provider>
  );
}
