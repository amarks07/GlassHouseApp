import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, BackHandler, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { Glass } from '@/components/Glass';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { CameraSheet } from './CameraSheet';
import { usePalette } from '@/state/theme';
import { setCameraOpen, SheetsContext, type SheetSpec } from './context';
import { RoomsEditorSheet } from './RoomsEditorSheet';
import { ThermostatSheet } from './ThermostatSheet';
import { DeviceSheet } from './DeviceSheet';
import { LightSheet } from './LightSheet';
import { PanelSheet } from './PanelSheet';
import { AlertSheet, NotificationsSheet } from '@/alerts/AlertSheets';
import { AppSheet } from '@/apps/AppSheet';
import { EventSheet, NewEventSheet } from '@/calendar/CalendarSheets';
import { AddWidgetSheet, TileSettingsSheet } from './WidgetSheets';

/**
 * Renders popups in-tree (not in a native Modal) so their glass can blur the
 * shared background. Phones get a bottom sheet you swipe down to dismiss;
 * tablets get a centered glass window.
 */
export function SheetHost({ children }: { children: ReactNode }) {
  const [spec, setSpec] = useState<SheetSpec | null>(null);
  const [visible, setVisible] = useState(false);
  // while the close animation runs, taps go through to what's underneath
  const [closing, setClosing] = useState(false);
  const [anim] = useState(() => new Animated.Value(0));
  const [dragY] = useState(() => new Animated.Value(0));
  const { isPhone, width, height, insets } = useLayoutMetrics();
  const isCamera = spec?.kind === 'camera';
  const isPanel = spec?.kind === 'panel' || spec?.kind === 'externalApp';
  // (the camera view itself asks for landscape when its video goes full screen on a phone)
  useEffect(() => {
    if (!(isCamera && visible)) setCameraOpen(false);
  }, [isCamera, visible]);
  const isBottomSheet = isPhone && !isCamera;
  const p = usePalette();

  // bumps on every open/close, so a close animation that finishes (or is cut short) after
  // another popup has opened doesn't clear the new one
  const generation = useRef(0);

  const open = useCallback(
    (s: SheetSpec) => {
      generation.current += 1;
      anim.stopAnimation();
      setClosing(false);
      setSpec(s);
      setVisible(true);
      dragY.setValue(0);
      Animated.spring(anim, { toValue: 1, useNativeDriver: Platform.OS !== 'web', bounciness: 3, speed: 16 }).start();
    },
    [anim, dragY],
  );

  const close = useCallback(() => {
    const mine = ++generation.current;
    setClosing(true);
    Animated.timing(anim, { toValue: 0, duration: 200, useNativeDriver: Platform.OS !== 'web' }).start(() => {
      if (generation.current !== mine) return;
      setVisible(false);
      setClosing(false);
      setSpec(null);
      dragY.setValue(0);
    });
  }, [anim, dragY]);

  // keyboards (web / desktop): Escape closes the popup, like Back does on Android
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [visible, close]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [visible, close]);

  const swipe = usePanGesture({
    runOnJS: true,
    enabled: isBottomSheet,
    activeOffsetY: 8,
    failOffsetX: [-20, 20],
    onUpdate: (e) => dragY.setValue(Math.max(0, e.translationY)),
    onDeactivate: (e) => {
      if (e.translationY > 120 || e.velocityY > 900) close();
      else Animated.spring(dragY, { toValue: 0, useNativeDriver: Platform.OS !== 'web' }).start();
    },
  });

  // pop-ups from alerts can close themselves (e.g. the doorbell camera after 60 s)
  const autoClose = spec && 'autoCloseSec' in spec ? (spec.autoCloseSec ?? 0) : 0;
  useEffect(() => {
    if (!autoClose) return;
    const t = setTimeout(close, autoClose * 1000);
    return () => clearTimeout(t);
  }, [spec, autoClose, close]);

  const api = useMemo(() => ({ open, close }), [open, close]);
  const isFlexibleSheet = isPanel || isCamera;

  let content: ReactNode = null;
  if (spec) {
    switch (spec.kind) {
      case 'light':
        content = <LightSheet {...spec} isPhone={isPhone} width={width} onClose={close} />;
        break;
      case 'camera':
        content = <CameraSheet entityId={spec.entityId} reason={spec.reason} onClose={close} />;
        break;
      case 'panel':
        content = <PanelSheet {...spec} onClose={close} />;
        break;
      case 'addWidget':
        content = <AddWidgetSheet onClose={close} at={spec.at} />;
        break;
      case 'tileSettings':
        content = <TileSettingsSheet widgetId={spec.widgetId} onClose={close} />;
        break;
      case 'newEvent':
        content = <NewEventSheet date={spec.date} onClose={close} />;
        break;
      case 'event':
        content = <EventSheet event={spec.event} onClose={close} />;
        break;
      case 'alert':
        content = <AlertSheet {...spec} onClose={close} />;
        break;
      case 'notifications':
        content = <NotificationsSheet onClose={close} />;
        break;
      case 'externalApp':
        content = <AppSheet appId={spec.appId} onClose={close} />;
        break;
      case 'rooms':
        content = <RoomsEditorSheet onClose={close} />;
        break;
      case 'device':
        content = <DeviceSheet entityId={spec.entityId} title={spec.title} onClose={close} />;
        break;
      case 'thermostat':
        content = <ThermostatSheet entityId={spec.entityId} widgetId={spec.widgetId} onClose={close} />;
        break;
    }
  }

  const sheetMaxH = isPhone ? height - insets.top - 24 : height - 64;
  // a camera opens full screen on phones; a large popup on tablets and computers
  const cameraWidth = isPhone ? width : Math.min(width - 48, 1440);
  const cameraHeight = isPhone ? height : Math.min(height - 48, 960);
  const sheetWidth = isCamera ? cameraWidth : isPhone ? width : Math.min(isPanel ? 1180 : spec?.kind === 'light' || spec?.kind === 'rooms' ? 940 : 620, width - 64);
  const translateY = isBottomSheet
    ? Animated.add(anim.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }), dragY)
    : anim.interpolate({ inputRange: [0, 1], outputRange: [30, 0] });
  const scale = isBottomSheet ? 1 : anim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] });

  return (
    <SheetsContext.Provider value={api}>
      {children}
      {visible && (
        <View style={StyleSheet.absoluteFill} pointerEvents={closing ? 'none' : 'box-none'}>
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: anim }]}>
            <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: p.overlay }]} onPress={close} accessibilityRole="button" accessibilityLabel="Close" />
          </Animated.View>
          <View style={[StyleSheet.absoluteFill, isBottomSheet ? styles.bottom : styles.center]} pointerEvents="box-none">
            <Animated.View
              style={{
                width: sheetWidth,
                // tall popups scroll inside the screen instead of running off it
                maxHeight: isCamera ? undefined : sheetMaxH,
                height: isCamera ? cameraHeight : isPanel ? sheetMaxH : undefined,
                opacity: isBottomSheet ? 1 : anim,
                transform: [{ translateY }, { scale }],
              }}>
              <Glass
                elevated
                radius={isCamera && !isPhone ? 30 : isCamera ? 0 : isPhone ? 0 : 34}
                style={[
                  isFlexibleSheet ? { flex: 1 } : { maxHeight: sheetMaxH },
                  isBottomSheet && { borderTopLeftRadius: 34, borderTopRightRadius: 34, borderBottomWidth: 0 },
                ]}>
                {isBottomSheet && (
                  <GestureDetector gesture={swipe}>
                    <View style={styles.grabberZone} accessibilityLabel="Swipe down to close">
                      <View style={[styles.grabber, { backgroundColor: p.textFaint }]} />
                    </View>
                  </GestureDetector>
                )}
                {isFlexibleSheet ? (
                  <View style={{ flex: 1, padding: isCamera ? 0 : 18, paddingTop: isPhone && !isCamera ? 4 : isCamera ? 0 : 18, paddingBottom: isCamera ? 0 : 18 + insets.bottom }}>{content}</View>
                ) : (
                  <ScrollView
                    keyboardShouldPersistTaps="handled"
                    style={{ flexGrow: 0, flexShrink: 1 }}
                    contentContainerStyle={{ padding: isPhone ? 18 : 28, paddingTop: isPhone ? 4 : 28, paddingBottom: (isPhone ? 24 : 28) + insets.bottom }}>
                    {content}
                  </ScrollView>
                )}
              </Glass>
            </Animated.View>
          </View>
        </View>
      )}
    </SheetsContext.Provider>
  );
}

const styles = StyleSheet.create({
  bottom: { alignItems: 'center', justifyContent: 'flex-end' },
  center: { alignItems: 'center', justifyContent: 'center' },
  grabberZone: { height: 28, alignItems: 'center', justifyContent: 'center' },
  grabber: { width: 44, height: 5, borderRadius: 3 },
});
