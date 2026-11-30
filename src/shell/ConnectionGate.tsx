import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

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
 * Wraps the dashboard screens. Until Home Assistant has delivered state it shows
 * a connecting spinner, a "can't connect" card, or a "not set up" card instead of
 * a grid full of empty tiles. Once state has arrived, a dropped connection only
 * shows a small "Reconnecting…" banner so the last known state stays visible.
 */
export function ConnectionGate({ children }: { children: ReactNode }) {
  const { status, error, haUrl, reconnect } = useHass();
  const { update } = useSettings();
  const ready = useHaReady();
  const router = useRouter();
  const { insets, isPhone } = useLayoutMetrics();
  const openSettings = () => router.navigate('/settings' as never);

  if (status === 'unconfigured') {
    return (
      <StateCard icon="server" title="Home Assistant isn't set up" body="Add your server's IP address and an access token to see your home here.">
        <Button label="Set up connection" kind="primary" icon="settings" onPress={openSettings} />
        <Button label="Use demo house" icon="sparkles" onPress={() => update({ demoMode: true })} />
      </StateCard>
    );
  }

  if (!ready) {
    if (status === 'error') {
      return (
        <StateCard icon="wifiOff" iconColor={colors.red} title={`Can't reach ${hostOf(haUrl)}`} body={error ?? 'Home Assistant did not respond.'}>
          <Button label="Try again" kind="primary" icon="refresh" onPress={reconnect} />
          <Button label="Connection settings" icon="settings" onPress={openSettings} />
        </StateCard>
      );
    }
    return <StateCard title={status === 'demo' ? 'Loading demo house…' : `Connecting to ${hostOf(haUrl)}…`} body="Fetching your devices" />;
  }

  const degraded = status === 'connecting' || status === 'error';
  return (
    <View style={{ flex: 1 }}>
      {children}
      {degraded && (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + (isPhone ? 8 : 14), left: 0, right: 0, alignItems: 'center' }}>
          <Glass radius={20} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 14 }}>
            {status === 'connecting' ? <Spinner size="small" /> : <Icon name="wifiOff" size={16} color={colors.red} />}
            <T v="label">{status === 'connecting' ? 'Reconnecting…' : 'Connection lost — showing last known state'}</T>
            {status === 'error' && (
              <Pressable onPress={reconnect} hitSlop={10} accessibilityRole="button">
                <T v="label" style={{ color: colors.blue }}>Retry</T>
              </Pressable>
            )}
          </Glass>
        </View>
      )}
    </View>
  );
}
