import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';

import { T } from '@/components/controls';
import { weatherLabel } from '@/ha/format';
import { useAllEntities } from '@/ha/HomeAssistantProvider';
import { useSettings } from '@/state/settings';

/** Dims to a clock + weather after the configured idle time. Any touch wakes it. */
export function useIdleScreensaver() {
  const { settings } = useSettings();
  const [asleep, setAsleep] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const minutes = settings.screensaverMinutes;

  const poke = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (minutes > 0) timer.current = setTimeout(() => setAsleep(true), minutes * 60_000);
  }, [minutes]);

  useEffect(() => {
    poke();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [poke]);

  const wake = useCallback(() => {
    setAsleep(false);
    poke();
  }, [poke]);

  return { asleep, poke, wake };
}

export function Screensaver({ visible, onWake }: { visible: boolean; onWake: () => void }) {
  const [fade] = useState(() => new Animated.Value(0));
  const [now, setNow] = useState(new Date());
  const entities = useAllEntities();
  const weather = Object.values(entities).find((e) => e.entity_id.startsWith('weather.'));

  useEffect(() => {
    Animated.timing(fade, { toValue: visible ? 1 : 0, duration: 600, useNativeDriver: Platform.OS !== 'web' }).start();
    if (!visible) return;
    const t = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(t);
  }, [visible, fade]);

  if (!visible) return null;
  const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
      <Pressable style={[StyleSheet.absoluteFill, styles.wrap]} onPress={onWake} accessibilityLabel="Wake">
        <T style={{ fontSize: 120, fontWeight: '200', letterSpacing: -4 }}>{time}</T>
        <T v="title" style={{ opacity: 0.8 }}>
          {now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}
        </T>
        {weather && (
          <View style={{ marginTop: 18, alignItems: 'center' }}>
            <T style={{ fontSize: 40, fontWeight: '300' }}>{Math.round(Number(weather.attributes.temperature))}°</T>
            <T v="caption">{weatherLabel(weather.state)}</T>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: 'rgba(0,0,0,0.82)', alignItems: 'center', justifyContent: 'center' },
});
