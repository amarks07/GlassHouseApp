import { Image, type ImageSource } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { HassEntity } from 'home-assistant-js-websocket';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';

import { T } from '@/components/controls';
import { Icon, type IconName } from '@/components/Icon';
import { nameOf, weatherLabel } from '@/ha/format';
import { useAllEntities } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { slideOrder } from '@/slideshow/sources';
import { fxForCondition, WeatherFx } from './WeatherFx';
import { AerialPlayer } from '@/aerial/AerialPlayer';
import { useAerials } from '@/aerial/useAerials';
import { useSlideshow, type SlideItem } from '@/slideshow/useSlideshow';
import { useSettings, type SlideshowSettings } from '@/state/settings';
import { colors } from '@/theme';

/* Anything (a doorbell pop-up, someone walking up to the hub) can wake the screen. */
const wakeListeners = new Set<() => void>();
export function requestWake() {
  wakeListeners.forEach((l) => l());
}
/* …and Settings can start it right away to preview it. */
const sleepListeners = new Set<() => void>();
export function requestSleep() {
  sleepListeners.forEach((l) => l());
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

  useEffect(() => {
    const sleep = () => setAsleep(true);
    sleepListeners.add(sleep);
    return () => {
      sleepListeners.delete(sleep);
    };
  }, []);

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
  // secure doors stay plain; only open / unlocked / moving ones get color
  const tone = door.secure ? 'rgba(255,255,255,0.85)' : door.busy ? colors.orange : colors.red;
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

/* ---------- photo slideshow ---------- */

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduce);
    return () => sub?.remove();
  }, []);
  return reduce;
}

function PhotoLayer({
  source,
  fit,
  zoomMs,
  still,
  onShown,
  onError,
}: {
  source: ImageSource | number;
  fit: 'cover' | 'contain';
  zoomMs: number;
  still: boolean;
  onShown: () => void;
  onError: () => void;
}) {
  const [opacity] = useState(() => new Animated.Value(0));
  const [scale] = useState(() => new Animated.Value(1));
  const native = Platform.OS !== 'web';
  const onLoad = () => {
    Animated.timing(opacity, { toValue: 1, duration: still ? 300 : 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: native }).start(() => onShown());
    // a slow drift (Ken Burns) keeps a still photo alive; skipped when reduce motion is on
    if (!still) Animated.timing(scale, { toValue: 1.07, duration: zoomMs, easing: Easing.linear, useNativeDriver: native }).start();
  };
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity, transform: [{ scale }] }]} accessible={false}>
      {fit === 'contain' && (
        // whole-photo mode: a blurred, darkened copy fills the bars instead of black
        <>
          <Image source={source} contentFit="cover" blurRadius={40} style={StyleSheet.absoluteFill} transition={0} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.35)' }]} />
        </>
      )}
      <Image source={source} contentFit={fit} style={StyleSheet.absoluteFill} transition={0} onLoad={onLoad} onError={onError} />
    </Animated.View>
  );
}

function Slideshow({
  items,
  resolve,
  cfg,
}: {
  items: SlideItem[];
  resolve: (i: SlideItem) => Promise<ImageSource | number>;
  cfg: SlideshowSettings;
}) {
  const still = useReduceMotion();
  const [seed] = useState(() => Math.floor(Math.random() * 1e9));
  const order = useMemo(() => slideOrder(items.length, cfg.shuffle, seed), [items.length, cfg.shuffle, seed]);
  const [pos, setPos] = useState(0);
  const [layers, setLayers] = useState<{ id: number; source: ImageSource | number }[]>([]);
  const failures = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intervalMs = Math.max(5, cfg.intervalSec) * 1000;

  const advance = useCallback((delay: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setPos((p) => p + 1), delay);
  }, []);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  useEffect(() => {
    if (!order.length) return;
    let alive = true;
    const item = items[order[pos % order.length]];
    resolve(item)
      .then((source) => {
        if (alive) setLayers((ls) => [...ls.slice(-1), { id: pos, source }]);
      })
      .catch(() => {
        failures.current += 1;
        // give up quietly if nothing loads; otherwise skip the bad one
        if (alive && failures.current < Math.min(order.length, 8)) advance(400);
      });
    return () => {
      alive = false;
    };
  }, [pos, order, items, resolve, advance]);

  const shown = (id: number) => {
    failures.current = 0;
    setLayers((ls) => ls.filter((l) => l.id >= id));
    if (order.length > 1) advance(intervalMs);
  };
  const failed = (id: number) => {
    failures.current += 1;
    setLayers((ls) => ls.filter((l) => l.id !== id));
    if (failures.current < Math.min(order.length, 8)) advance(400);
  };

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', overflow: 'hidden' }]} pointerEvents="none">
      {layers.map((l) => (
        <PhotoLayer
          key={l.id}
          source={l.source}
          fit={cfg.fit}
          still={still}
          zoomMs={intervalMs + 2000}
          onShown={() => shown(l.id)}
          onError={() => failed(l.id)}
        />
      ))}
    </View>
  );
}

export function Screensaver({ visible, onWake }: { visible: boolean; onWake: () => void }) {
  const [fade] = useState(() => new Animated.Value(0));
  const [now, setNow] = useState(new Date());
  const entities = useAllEntities();
  const { isPhone, insets } = useLayoutMetrics();
  const show = useSlideshow(visible);
  const { settings } = useSettings();
  const aerials = useAerials(visible && settings.screensaverStyle === 'aerial');
  const [aerialLabel, setAerialLabel] = useState<string | null>(null);
  const aerial = settings.screensaverStyle === 'aerial' && aerials.status === 'ready' && aerials.videos.length > 0;
  const photos = !aerial && show.status === 'ready';
  const list = Object.values(entities);
  const weather = list.find((e) => e.entity_id.startsWith('weather.'));
  // older saved choices (clouds, sun…) no longer exist: treat them as 'match the weather'
  const fx = settings.weatherFx === 'off' ? null : settings.weatherFx === 'rain' || settings.weatherFx === 'snow' || settings.weatherFx === 'storm' ? settings.weatherFx : fxForCondition(weather?.state);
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
  const date = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  const temp = weather ? `${Math.round(Number(weather.attributes.temperature))}°` : null;

  if (photos || aerial) {
    // Photos / Aerials: the picture is the star. Time, weather and doors sit small along the bottom over a scrim.
    const showBar = aerial || show.cfg.showClock;
    return (
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
        {aerial ? (
          <AerialPlayer videos={aerials.videos} cache={aerials.cfg.cacheVideos} onVideo={(v) => setAerialLabel(v.label)} />
        ) : (
          <Slideshow items={show.items} resolve={show.resolve} cfg={show.cfg} />
        )}
        {fx && <WeatherFx kind={fx} />}
        {aerial && aerials.cfg.showLabels && aerialLabel && (
          <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + (isPhone ? 20 : 28), left: isPhone ? 24 : 40, right: 24 }}>
            <T media v="title" style={[styles.shadow, { opacity: 0.9 }]} accessibilityLiveRegion="polite">
              {aerialLabel}
            </T>
          </View>
        )}
        <Pressable style={StyleSheet.absoluteFill} onPress={onWake} accessibilityLabel={`Wake. ${time}, ${date}`} accessibilityRole="button">
          {showBar && (
            <>
              <LinearGradient
                pointerEvents="none"
                colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0.7)']}
                style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: isPhone ? 340 : 300 }}
              />
              <View
                style={[
                  styles.photoBar,
                  isPhone && { flexDirection: 'column', alignItems: 'flex-start' },
                  { paddingBottom: insets.bottom + (isPhone ? 24 : 32), paddingHorizontal: isPhone ? 24 : 40 },
                ]}>
                <View>
                  <T media style={[styles.shadow, { fontSize: isPhone ? 72 : 88, fontWeight: '200', letterSpacing: -3 }]}>
                    {time}
                  </T>
                  <T media v="title" style={styles.shadow}>
                    {date}
                    {temp ? `  ·  ${temp} ${weatherLabel(weather!.state)}` : ''}
                  </T>
                </View>
                {doors.length > 0 && (
                  <View style={[styles.doors, { justifyContent: isPhone ? 'flex-start' : 'flex-end', flexShrink: 1, maxWidth: isPhone ? undefined : 560 }]}>
                    {doors.map((d) => (
                      <DoorChip key={d.id} door={d} compact />
                    ))}
                  </View>
                )}
              </View>
            </>
          )}
        </Pressable>
      </Animated.View>
    );
  }

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
      <Pressable
        style={[StyleSheet.absoluteFill, styles.wrap, { paddingTop: insets.top, paddingBottom: insets.bottom + 16 }]}
        onPress={onWake}
        accessibilityRole="button"
        accessibilityLabel="Wake">
        {fx && <WeatherFx kind={fx} />}
        {/* equal spacers keep the clock centred; the doors sit centred in the space under the weather */}
        <View style={{ flex: 1 }} />
        <View style={{ alignItems: 'center' }}>
          <T media style={{ fontSize: isPhone ? 96 : 120, fontWeight: '200', letterSpacing: -4 }}>
            {time}
          </T>
          <T media v="title" style={{ opacity: 0.8 }}>
            {date}
          </T>
          {weather && (
            <View style={{ marginTop: 18, alignItems: 'center' }}>
              <T media style={{ fontSize: 40, fontWeight: '300' }}>
                {temp}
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
  photoBar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 },
  shadow: { textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 12, textShadowOffset: { width: 0, height: 1 } },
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
