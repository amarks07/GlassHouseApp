import { useRouter } from 'expo-router';
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';

import { Button, Spinner, T } from '@/components/controls';
import { holdEntry, releaseEntry } from '@/components/Enter';
import { Glass } from '@/components/Glass';
import { HausLoader } from '@/components/HausLoader';
import { Icon, type IconName } from '@/components/Icon';
import { useHaReady, useHass } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { colors } from '@/theme';
import { TokenRenewal } from './TokenRenewal';

function hostOf(url: string) {
  return url.replace(/^https?:\/\//, '').replace(/\/.*$/, '') || 'Home Assistant';
}

function StateCard({ icon, iconColor, title, body, children }: { icon?: IconName; iconColor?: string; title: string; body?: string; children?: ReactNode }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <Glass radius={30} style={{ width: '100%', maxWidth: 460, padding: 28, alignItems: 'center' }}>
        {icon ? (
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: iconColor ?? colors.blue, alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
            <Icon name={icon} size={30} color="#fff" />
          </View>
        ) : (
          <Spinner size="large" style={{ marginBottom: 16, height: 64 }} />
        )}
        <T v="title" style={{ textAlign: 'center' }}>{title}</T>
        {body ? <T v="caption" style={{ textAlign: 'center', marginTop: 8, fontSize: 14 }}>{body}</T> : null}
        {children ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 20 }}>{children}</View> : null}
      </Glass>
    </View>
  );
}

/**
 * Wraps the dashboard screens. "Not set up" shows a card here; launching, reconnecting and
 * disconnected are covered by the full-screen ConnectionScreen (rendered by AppShell).
 */
export function ConnectionGate({ children }: { children: ReactNode }) {
  const { status } = useHass();
  const ready = useHaReady();
  const router = useRouter();
  const openSettings = () => router.navigate('/settings' as never);

  if (status === 'unconfigured') {
    return (
      <StateCard icon="server" title="Home Assistant isn't set up" body="Add your server's IP address and an access token to see your home here.">
        <Button label="Set up connection" kind="primary" icon="settings" onPress={openSettings} />
      </StateCard>
    );
  }
  // nothing to show until state arrives — the connection screen covers this
  if (!ready) return <View style={{ flex: 1 }} />;
  return <View style={{ flex: 1 }}>{children}</View>;
}

export type ConnectionPhase = 'launching' | 'reconnecting' | 'disconnected' | 'tokenExpired' | null;

/** Which full-screen connection state to show (null: none). Pure. */
export function connectionPhase(status: string, ready: boolean, tokenRejected = false): ConnectionPhase {
  if (status === 'unconfigured') return null;
  if (status === 'error') return tokenRejected ? 'tokenExpired' : 'disconnected';
  if (!ready) return 'launching';
  if (status === 'connecting') return 'reconnecting';
  return null;
}

/**
 * Keeps the launch screen up until its minimum time has passed, even if Home Assistant was
 * ready sooner (not while hidden on Settings). Pure.
 */
export function launchPhase(
  phase: ConnectionPhase,
  { launched, launchMinDone, hidden }: { launched: boolean; launchMinDone: boolean; hidden: boolean },
): ConnectionPhase {
  if (phase === null && launched && !launchMinDone && !hidden) return 'launching';
  return phase;
}

/** Brief blips (a phone waking, Wi-Fi roaming) don't flash the reconnecting screen. */
const RECONNECT_GRACE_MS = 1500;

/** The launch screen stays up at least this long, so a fast connection doesn't just flash it. */
export const MIN_LAUNCH_MS = 1400;

/**
 * Full-screen page over the whole app while it launches, reconnects or can't reach Home
 * Assistant — each with its own icon and message. Hidden on Settings so the connection can
 * be fixed. Fades in and out.
 */
export function ConnectionScreen({ hidden }: { hidden: boolean }) {
  const { status, error, haUrl, reconnect, tokenRejected } = useHass();
  const ready = useHaReady();
  const router = useRouter();
  const { insets } = useLayoutMetrics();
  const raw = hidden ? null : connectionPhase(status, ready, tokenRejected);

  // reconnecting waits out the grace period before it shows
  const [graceOver, setGraceOver] = useState<boolean>(false);
  useEffect(() => {
    if (raw !== 'reconnecting') return;
    const t = setTimeout(() => setGraceOver(true), RECONNECT_GRACE_MS);
    return () => {
      clearTimeout(t);
      setGraceOver(false);
    };
  }, [raw]);
  // the launch screen keeps its minimum time on screen (counted from app start), then fades out
  const [launchMinDone, setLaunchMinDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLaunchMinDone(true), MIN_LAUNCH_MS);
    return () => clearTimeout(t);
  }, []);
  const [launched, setLaunched] = useState(raw === 'launching');
  if (raw === 'launching' && !launched) setLaunched(true);
  const phase = launchPhase(raw === 'reconnecting' && !graceOver ? null : raw, { launched, launchMinDone, hidden });

  // keep the last phase on screen while fading out
  const [shown, setShown] = useState<ConnectionPhase>(phase);
  const [opacity] = useState(() => new Animated.Value(phase ? 1 : 0));
  const [prevPhase, setPrevPhase] = useState<ConnectionPhase>(phase);
  if (prevPhase !== phase) {
    setPrevPhase(phase);
    if (phase) setShown(phase);
  }
  // Tiles wait (hidden) while this screen covers them. Layout effect: it runs before the
  // dashboard's own entry effects in the same commit, so they never start underneath.
  useLayoutEffect(() => {
    if (shown) holdEntry();
  }, [shown]);
  useEffect(() => () => releaseEntry(), []);
  useEffect(() => {
    Animated.timing(opacity, { toValue: phase ? 1 : 0, duration: phase ? 220 : 380, useNativeDriver: Platform.OS !== 'web' }).start(({ finished }) => {
      if (finished && !phase) {
        setShown(null);
        // only now, with this screen gone, does the dashboard animate in
        releaseEntry();
      }
    });
  }, [phase, opacity]);

  if (!shown) return null;
  const host = hostOf(haUrl);
  const demo = status === 'demo';
  const view =
    shown === 'launching'
      ? { icon: 'home' as IconName, color: colors.blue, title: demo ? 'Opening the demo house' : 'Starting Haus Marks', body: demo ? 'Setting up the sample home…' : `Connecting to ${host} and loading your home…`, busy: true }
      : shown === 'reconnecting'
        ? { icon: 'refresh' as IconName, color: colors.orange, title: 'Reconnecting…', body: `The connection to ${host} dropped. Your dashboard comes back as soon as it reconnects.`, busy: true }
        : { icon: 'wifiOff' as IconName, color: colors.red, title: `Disconnected from ${host}`, body: `${error ?? 'Home Assistant did not respond.'} Trying again automatically.`, busy: false };

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity, zIndex: 50 }]}
      pointerEvents={phase ? 'auto' : 'none'}
      accessibilityViewIsModal
      accessibilityLiveRegion="polite">
      <Glass radius={0} elevated style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 28, paddingTop: insets.top + 28, paddingBottom: insets.bottom + 28 }]}>
        {shown === 'tokenExpired' ? (
          <TokenRenewal />
        ) : (
        <View style={{ width: '100%', maxWidth: 480, alignItems: 'center' }}>
          {shown === 'launching' ? (
            // the app icon, coming to life: the same HM roof mark the launcher and splash show
            <View style={{ width: 112, height: 112, borderRadius: 28, backgroundColor: '#1c1a52', alignItems: 'center', justifyContent: 'center', marginBottom: 22 }}>
              <HausLoader size={84} label={null} />
            </View>
          ) : (
            <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: view.color, alignItems: 'center', justifyContent: 'center', marginBottom: 22 }}>
              <Icon name={view.icon} size={44} color="#fff" />
            </View>
          )}
          <T v="hero" style={{ textAlign: 'center', fontSize: 30 }}>{view.title}</T>
          <T v="caption" style={{ textAlign: 'center', marginTop: 10, fontSize: 15, lineHeight: 21 }}>{view.body}</T>
          {view.busy && shown !== 'launching' ? <Spinner size="large" style={{ marginTop: 26 }} /> : null}
          {shown === 'disconnected' && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 26 }}>
              <Button label="Try again" kind="primary" icon="refresh" onPress={reconnect} />
              <Button label="Connection settings" icon="settings" onPress={() => router.navigate('/settings?section=ha' as never)} />
            </View>
          )}
        </View>
        )}
      </Glass>
    </Animated.View>
  );
}
