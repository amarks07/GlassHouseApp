import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';

import { Button, Segmented, T } from '@/components/controls';
import { Glass } from '@/components/Glass';
import { Icon } from '@/components/Icon';
import { addressCandidates } from '@/ha/diagnose';
import { findConnection } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useInputStyle } from '@/sheets/EntityPicker';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors, type ThemeMode } from '@/theme';

/**
 * First-run setup. Shown until the user connects to a Home Assistant server
 * (or picks the demo house). Everything here can be changed later in Settings.
 */
export function Onboarding() {
  const { settings, update } = useSettings();
  const { insets, isPhone } = useLayoutMetrics();
  const p = usePalette();
  const inputStyle = useInputStyle();
  const [address, setAddress] = useState(settings.haUrl);
  const [token, setToken] = useState(settings.haToken);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canConnect = address.trim() !== '' && token.trim() !== '' && !busy;

  const connect = async () => {
    if (!canConnect) return;
    setBusy(true);
    setError(null);
    const res = await findConnection(address, token.trim());
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    update({ haUrl: res.url, haToken: token.trim(), demoMode: false, onboarded: true });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          alignItems: 'center',
          padding: isPhone ? 16 : 32,
          paddingTop: insets.top + 24,
          paddingBottom: insets.bottom + 24,
        }}>
        <Glass radius={32} style={{ width: '100%', maxWidth: 520, padding: isPhone ? 22 : 32 }}>
          <View style={{ width: 60, height: 60, borderRadius: 20, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center', marginBottom: 18 }}>
            <Icon name="home" size={30} color="#fff" />
          </View>
          <T v="hero">Welcome to Glass House</T>
          <T v="caption" style={{ fontSize: 14, marginTop: 6, marginBottom: 22 }}>
            Connect to your Home Assistant server to get started. You can change this any time in Settings.
          </T>

          <T v="section" style={{ marginBottom: 6 }}>Home Assistant IP address or hostname</T>
          <TextInput
            value={address}
            onChangeText={(t) => {
              setAddress(t);
              setError(null);
            }}
            placeholder="192.168.1.50"
            placeholderTextColor={p.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="next"
            accessibilityLabel="Home Assistant address"
            style={inputStyle}
          />
          <T v="caption" style={{ marginTop: 6 }}>
            {address.trim() ? tryText(address) : 'Leave the port off and port 8123, then port 80, are tried.'}
          </T>

          <T v="section" style={{ marginTop: 16, marginBottom: 6 }}>Long-lived access token</T>
          <TextInput
            value={token}
            onChangeText={(t) => {
              setToken(t);
              setError(null);
            }}
            placeholder="Paste token"
            placeholderTextColor={p.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            returnKeyType="go"
            onSubmitEditing={connect}
            accessibilityLabel="Access token"
            style={inputStyle}
          />
          <T v="caption" style={{ marginTop: 6 }}>
            In Home Assistant: your profile → Security → Long-lived access tokens → Create token.
          </T>

          {error && (
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginTop: 16, padding: 12, borderRadius: 14, backgroundColor: 'rgba(255,69,58,0.14)' }}>
              <Icon name="wifiOff" size={18} color={colors.red} />
              <T v="caption" style={{ flex: 1, color: p.text }}>{error}</T>
            </View>
          )}

          <Button
            label={busy ? 'Connecting…' : 'Connect'}
            kind="primary"
            icon="check"
            loading={busy}
            disabled={!canConnect}
            onPress={connect}
            style={{ marginTop: 20, alignSelf: 'stretch', justifyContent: 'center' }}
          />
          <Button
            label="Explore the demo house instead"
            icon="sparkles"
            onPress={() => update({ demoMode: true, onboarded: true })}
            style={{ marginTop: 10, alignSelf: 'stretch', justifyContent: 'center' }}
          />

          <T v="section" style={{ marginTop: 24, marginBottom: 8 }}>Appearance</T>
          <Segmented<ThemeMode>
            value={settings.theme}
            onChange={(v) => update({ theme: v })}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
        </Glass>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function tryText(input: string): string {
  const c = addressCandidates(input);
  return c.length > 1 ? `Will try ${c[0]}, then ${c.slice(1).join(', ')}` : `Will connect to ${c[0] ?? ''}`;
}
