import type { HassEntity } from 'home-assistant-js-websocket';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';

import { T } from '@/components/controls';
import { Icon, type IconName } from '@/components/Icon';
import { nameOf, weatherLabel } from '@/ha/format';
import { useAllEntities } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSettings } from '@/state/settings';
import { colors } from '@/theme';

/* Anything (a doorbell pop-up, someone walking up to the hub) can wake the screen. */
const wakeListeners = new Set<() => void>();
export function requestWake() {
  wakeListeners.forEach((l) => l());
}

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

  useEffect(() => {
    wakeListeners.add(wake);
    return () => {
      wakeListeners.delete(wake);
    };
  }, [wake]);

  return { asleep, poke, wake };
}

const DOOR_COVERS = ['garage', 'door', 'gate'];

interface DoorStatus {
  id: string;
  name: string;
  icon: IconName;
  label: string;
  /** secure = locked / closed */
  secure: boolean;
  busy: boolean;
}

function doorStatus(e: HassEntity): DoorStatus | null {
  const name = nameOf(e);
  if (e.entity_id.startsWith('lock.')) {
    const s = e.state;
    return {
      id: e.entity_id,
      name,
      icon: s === 'locked' ? 'lock' : 'unlock',
      label: { locked: 'Locked', unlocked: 'Unlocked', locking: 'Locking…', unlocking: 'Unlocking…', jammed: 'Jammed', open: 'Open' }[s] ?? s,
      secure: s === 'locked',
      busy: s === 'locking' || s === 'unlocking',
    };
  }
  if (e.entity_id.startsWith('cover.') && DOOR_COVERS.includes(String(e.attributes.device_class))) {
    const s = e.state;
    return {
      id: e.entity_id,
      name,
      icon: 'garage',
      label: { closed: 'Closed', open: 'Open', opening: 'Opening…', closing: 'Closing…' }[s] ?? s,
      secure: s === 'closed',
      busy: s === 'opening' || s === 'closing',
    };
  }
  return null;
}

function DoorChip({ door, compact }: { door: DoorStatus; compact: boolean }) {
  const tone = door.secure ? colors.green : door.busy ? colors.orange : colors.red;
  return (
    <View
      accessibilityLabel={`${door.name} ${door.label}`}
      style={[styles.chip, compact && { paddingHorizontal: 12, paddingVertical: 10, minWidth: 140 }]}>
      <View style={[styles.chipIcon, { backgroundColor: door.secure ? 'rgba(255,255,255,0.12)' : tone }]}>
        <Icon name={door.icon} size={18} color={door.secure ? tone : '#fff'} />
      </View>
      <View style={{ flexShrink: 1 }}>
        <T media v="label" numberOfLines={1}>
          {door.name}
        </T>
        <T media v="caption" numberOfLines={1} style={{ color: door.secure ? 'rgba(255,255,255,0.6)' : tone, fontWeight: '600' }}>
          {door.label}
        </T>
      </View>
    </View>
  );
}

export function Screensaver({ visible, onWake }: { visible: boolean; onWake: () => void }) {
  const [fade] = useState(() => new Animated.Value(0));
  const [now, setNow] = useState(new Date());
  const entities = useAllEntities();
  const { isPhone, insets } = useLayoutMetrics();
  const list = Object.values(entities);
  const weather = list.find((e) => e.entity_id.startsWith('weather.'));
  // open / unlocked first so problems are what you see at a glance
  const doors = list
    .map(doorStatus)
    .filter((d): d is DoorStatus => d !== null)
    .sort((a, b) => Number(a.secure) - Number(b.secure) || a.name.localeCompare(b.name));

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
      <Pressable
        style={[StyleSheet.absoluteFill, styles.wrap, { paddingTop: insets.top, paddingBottom: insets.bottom + 16 }]}
        onPress={onWake}
        accessibilityLabel="Wake">
        {/* equal spacers keep the clock centred; the doors sit centred in the space under the weather */}
        <View style={{ flex: 1 }} />
        <View style={{ alignItems: 'center' }}>
          <T media style={{ fontSize: isPhone ? 96 : 120, fontWeight: '200', letterSpacing: -4 }}>
            {time}
          </T>
          <T media v="title" style={{ opacity: 0.8 }}>
            {now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}
          </T>
          {weather && (
            <View style={{ marginTop: 18, alignItems: 'center' }}>
              <T media style={{ fontSize: 40, fontWeight: '300' }}>
                {Math.round(Number(weather.attributes.temperature))}°
              </T>
              <T media v="caption">
                {weatherLabel(weather.state)}
              </T>
            </View>
          )}
        </View>
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 16 }}>
          {doors.length > 0 && (
            <View style={styles.doors}>
              {doors.map((d) => (
                <DoorChip key={d.id} door={d} compact={isPhone} />
              ))}
            </View>
          )}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // a shade over the background; the interface itself is hidden while asleep
  wrap: { backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center' },
  doors: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, maxWidth: 760 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minWidth: 170,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  chipIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
