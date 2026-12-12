import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';

import { Button, Spinner, T } from '@/components/controls';
import { Glass } from '@/components/Glass';
import { Icon, type IconName } from '@/components/Icon';
import { useHaReady, useHass } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSettings } from '@/state/settings';
import { colors } from '@/theme';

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
  const { update } = useSettings();
  const ready = useHaReady();
  const router = useRouter();
  const openSettings = () => router.navigate('/settings' as never);

  if (status === 'unconfigured') {
    return (
      <StateCard icon="server" title="Home Assistant isn't set up" body="Add your server's IP address and an access token to see your home here.">
        <Button label="Set up connection" kind="primary" icon="settings" onPress={openSettings} />
        <Button label="Use demo house" icon="sparkles" onPress={() => update({ demoMode: true })} />
      </StateCard>
    );
  }
  // nothing to show until state arrives — the connection screen covers this
  if (!ready) return <View style={{ flex: 1 }} />;
  return <View style={{ flex: 1 }}>{children}</View>;
}

export type ConnectionPhase = 'launching' | 'reconnecting' | 'disconnected' | null;

/** Which full-screen connection state to show (null: none). Pure. */
export function connectionPhase(status: string, ready: boolean): ConnectionPhase {
  if (status === 'unconfigured') return null;
  if (status === 'error') return 'disconnected';
  if (!ready) return 'launching';
  if (status === 'connecting') return 'reconnecting';
  return null;
}

/** Brief blips (a phone waking, Wi-Fi roaming) don't flash the reconnecting screen. */
const RECONNECT_GRACE_MS = 1500;

/**
 * Full-screen page over the whole app while it launches, reconnects or can't reach Home
 * Assistant — each with its own icon and message. Hidden on Settings so the connection can
 * be fixed. Fades in and out.
 */
export function ConnectionScreen({ hidden }: { hidden: boolean }) {
  const { status, error, haUrl, reconnect } = useHass();
  const { update } = useSettings();
  const ready = useHaReady();
  const router = useRouter();
  const { insets } = useLayoutMetrics();
  const raw = hidden ? null : connectionPhase(status, ready);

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
  const phase = raw === 'reconnecting' && !graceOver ? null : raw;

  // keep the last phase on screen while fading out
  const [shown, setShown] = useState<ConnectionPhase>(phase);
  const [opacity] = useState(() => new Animated.Value(phase ? 1 : 0));
  const [prevPhase, setPrevPhase] = useState<ConnectionPhase>(phase);
  if (prevPhase !== phase) {
    setPrevPhase(phase);
    if (phase) setShown(phase);
  }
  useEffect(() => {
    Animated.timing(opacity, { toValue: phase ? 1 : 0, duration: phase ? 220 : 380, useNativeDriver: Platform.OS !== 'web' }).start(({ finished }) => {
      if (finished && !phase) setShown(null);
    });
  }, [phase, opacity]);

  if (!shown) return null;
  const host = hostOf(haUrl);
  const demo = status === 'demo';
  const view =
    shown === 'launching'
      ? { icon: 'home' as IconName, color: colors.blue, title: demo ? 'Opening the demo house' : 'Starting Glass House', body: demo ? 'Setting up the sample home…' : `Connecting to ${host} and loading your home…`, busy: true }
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
        <View style={{ width: '100%', maxWidth: 480, alignItems: 'center' }}>
          <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: view.color, alignItems: 'center', justifyContent: 'center', marginBottom: 22 }}>
            <Icon name={view.icon} size={44} color="#fff" />
          </View>
          <T v="hero" style={{ textAlign: 'center', fontSize: 30 }}>{view.title}</T>
          <T v="caption" style={{ textAlign: 'center', marginTop: 10, fontSize: 15, lineHeight: 21 }}>{view.body}</T>
          {view.busy ? <Spinner size="large" style={{ marginTop: 26 }} /> : null}
          {shown === 'disconnected' && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 26 }}>
              <Button label="Try again" kind="primary" icon="refresh" onPress={reconnect} />
              <Button label="Connection settings" icon="settings" onPress={() => router.navigate('/settings?section=ha' as never)} />
              <Button label="Use demo house" icon="sparkles" onPress={() => update({ demoMode: true })} />
            </View>
          )}
        </View>
      </Glass>
    </Animated.View>
  );
}
