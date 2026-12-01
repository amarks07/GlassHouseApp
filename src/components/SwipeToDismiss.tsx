import { useState, type ReactNode } from 'react';
import { Animated, type LayoutChangeEvent, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { T, useHaptic } from './controls';
import { Icon } from './Icon';

/**
 * Swipe a row sideways (either way) to dismiss it. Short swipes spring back. Screen readers get
 * a "Dismiss" action instead of the gesture.
 */
export function SwipeToDismiss({ onDismiss, label, children }: { onDismiss: () => void; label: string; children: ReactNode }) {
  const haptic = useHaptic();
  const [x] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(320);
  const out = (dir: number) => {
    haptic('medium');
    Animated.timing(x, { toValue: dir * (width + 40), duration: 180, useNativeDriver: false }).start(() => onDismiss());
  };
  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    onUpdate: (e) => x.setValue(e.translationX),
    onDeactivate: (e) => {
      const far = Math.abs(e.translationX) > width * 0.35;
      const fast = Math.abs(e.velocityX) > 800 && Math.abs(e.translationX) > 40;
      if (far || fast) out(Math.sign(e.translationX) || 1);
      else Animated.spring(x, { toValue: 0, useNativeDriver: false, bounciness: 6 }).start();
    },
  });
  const reveal = x.interpolate({ inputRange: [-width * 0.35, -20, 0, 20, width * 0.35], outputRange: [1, 0.3, 0, 0.3, 1], extrapolate: 'clamp' });
  return (
    <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
      {/* what's underneath while swiping */}
      <Animated.View
        pointerEvents="none"
        style={{ position: 'absolute', inset: 0, borderRadius: 18, backgroundColor: '#c62828', opacity: reveal, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 }}>
        <Icon name="trash" size={20} color="#fff" />
        <T v="label" media>Dismiss</T>
        <Icon name="trash" size={20} color="#fff" />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View
          accessible
          accessibilityLabel={label}
          accessibilityHint="Swipe left or right to dismiss"
          accessibilityActions={[{ name: 'dismiss', label: 'Dismiss' }]}
          onAccessibilityAction={(e) => e.nativeEvent.actionName === 'dismiss' && out(1)}
          style={{ transform: [{ translateX: x }] }}>
          {children}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
