import { useRef, useState, type ReactNode } from 'react';
import { Animated, Platform, Pressable, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';

import { T, useHaptic } from './controls';
import { Icon } from './Icon';
import { doubleTap, NO_ZOOM, pan, pinch, type Zoom } from './zoom';

/**
 * Pinch to zoom (up to 5×), drag to look around while zoomed, double-tap to zoom in on a
 * spot or back out. Used for the camera view's live video and recordings. A "Reset"
 * chip shows the zoom level while zoomed (and is the accessible way back out).
 */
export function ZoomableView({ children }: { children: ReactNode }) {
  const haptic = useHaptic();
  const [size, setSize] = useState({ w: 1, h: 1 });
  const [scale] = useState(() => new Animated.Value(1));
  const [tx] = useState(() => new Animated.Value(0));
  const [ty] = useState(() => new Animated.Value(0));
  const [shown, setShown] = useState<Zoom>(NO_ZOOM);
  // current zoom and the zoom when a gesture began (read in gesture callbacks only)
  const zoom = useRef<Zoom>(NO_ZOOM);
  const start = useRef<Zoom>(NO_ZOOM);

  const apply = (z: Zoom, animate = false) => {
    zoom.current = z;
    if (animate) {
      const native = Platform.OS !== 'web';
      Animated.parallel([
        Animated.spring(scale, { toValue: z.s, useNativeDriver: native, bounciness: 0, speed: 18 }),
        Animated.spring(tx, { toValue: z.x, useNativeDriver: native, bounciness: 0, speed: 18 }),
        Animated.spring(ty, { toValue: z.y, useNativeDriver: native, bounciness: 0, speed: 18 }),
      ]).start();
    } else {
      scale.setValue(z.s);
      tx.setValue(z.x);
      ty.setValue(z.y);
    }
  };
  const settle = () => setShown(zoom.current);

  const pinchG = usePinchGesture({
    runOnJS: true,
    onBegin: () => {
      start.current = zoom.current;
    },
    onUpdate: (e) => apply(pinch(start.current, e.scale, e.focalX, e.focalY, size.w, size.h)),
    onDeactivate: settle,
  });
  const panG = usePanGesture({
    runOnJS: true,
    enabled: shown.s > 1,
    maxPointers: 1,
    onBegin: () => {
      start.current = zoom.current;
    },
    onUpdate: (e) => apply(pan(start.current, e.translationX, e.translationY, size.w, size.h)),
    onDeactivate: settle,
  });
  const tapG = useTapGesture({
    runOnJS: true,
    numberOfTaps: 2,
    onActivate: (e) => {
      haptic('select');
      const z = doubleTap(zoom.current, e.x, e.y, size.w, size.h);
      apply(z, true);
      setShown(z);
    },
  });
  const gesture = useSimultaneousGestures(pinchG, panG, tapG);

  const reset = () => {
    apply(NO_ZOOM, true);
    setShown(NO_ZOOM);
  };

  return (
    <View style={{ flex: 1, overflow: 'hidden' }} onLayout={(e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <GestureDetector gesture={gesture}>
        <Animated.View style={{ flex: 1, transform: [{ translateX: tx }, { translateY: ty }, { scale }] }}>{children}</Animated.View>
      </GestureDetector>
      {shown.s > 1.05 && (
        <Pressable
          onPress={reset}
          accessibilityRole="button"
          accessibilityLabel={`Zoomed ${shown.s.toFixed(1)} times. Reset zoom`}
          style={{ position: 'absolute', right: 12, bottom: 12, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.55)' }}>
          <Icon name="expand" size={16} color="#fff" />
          <T v="label" media>{`${shown.s.toFixed(1)}× · Reset`}</T>
        </Pressable>
      )}
    </View>
  );
}
