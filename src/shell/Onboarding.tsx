import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { Button, Segmented, T } from '@/components/controls';
import { Glass } from '@/components/Glass';
import { Icon } from '@/components/Icon';
import { SignInError, signInWithHomeAssistant, type HaOAuth } from '@/ha/auth';
import { addressCandidates } from '@/ha/diagnose';
import { findConnection, findServer, type HaUser } from '@/ha/HomeAssistantProvider';
import { HaUserCard } from '@/shell/HaUserCard';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useInputStyle } from '@/sheets/EntityPicker';
import { demoHouseAvailable } from '@/state/flags';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors, type ThemeMode } from '@/theme';

type Found = { url: string; user: HaUser | null } & ({ auth: HaOAuth; token?: undefined } | { token: string; auth?: undefined });

/**
 * Sign in: the Home Assistant login is the Haus Marks login. Enter the server's address, then
 * sign in on Home Assistant's own page (or, under Advanced, paste a long-lived token). Shows who
 * signed in before going on. Test builds can also open the demo house.
 */
export function Onboarding() {
  const { settings, update } = useSettings();
  const { insets, isPhone } = useLayoutMetrics();
  const p = usePalette();
  const inputStyle = useInputStyle();
  const [address, setAddress] = useState(settings.haUrl);
  const [useToken, setUseToken] = useState(false);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState<'signin' | 'token' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<Found | null>(null);

  const signIn = async () => {
    if (!address.trim() || busy) return;
    setBusy('signin');
    setError(null);
    try {
      const server = await findServer(address);
      if (!server.ok) return setError(server.error);
      const auth = await signInWithHomeAssistant(server.url);
      if (!auth) return; // closed the login page
      const res = await findConnection(server.url, auth);
      if (!res.ok) return setError(res.error);
      setFound({ url: res.url, user: res.user, auth });
    } catch (e) {
      setError(e instanceof SignInError ? e.message : 'Signing in did not finish. Try again.');
    } finally {
      setBusy(null);
    }
  };

  const connectWithToken = async () => {
    if (!address.trim() || !token.trim() || busy) return;
    setBusy('token');
    setError(null);
    const res = await findConnection(address, token.trim());
    setBusy(null);
    if (!res.ok) return setError(res.error);
    setFound({ url: res.url, user: res.user, token: token.trim() });
  };

  const finish = () => {
    if (!found) return;
    update({ haUrl: found.url, haToken: found.token ?? '', haAuth: found.auth ?? null, demoMode: false, onboarded: true });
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
          <T v="hero">Welcome to Haus Marks</T>
          <T v="caption" style={{ fontSize: 14, marginTop: 6, marginBottom: 22 }}>
            Sign in with your Home Assistant account. It is your Haus Marks account too: your settings follow you to every device you sign in on.
          </T>

          {found ? (
            <>
              <T v="section" style={{ marginBottom: 8 }}>Signed in as</T>
              <HaUserCard user={found.user} server={found.url} />
              <T v="caption" style={{ marginTop: 8 }}>
                {found.user && !found.user.isAdmin
                  ? 'This user is not a Home Assistant administrator, so saving schedules and automations to Home Assistant won\u2019t work. Sign in as an administrator for those.'
                  : 'Everything you do in Haus Marks happens as this Home Assistant user.'}
              </T>
              <Button
                label={found.user ? `Continue as ${found.user.name}` : 'Continue'}
                kind="primary"
                icon="check"
                onPress={finish}
                style={{ marginTop: 20, alignSelf: 'stretch', justifyContent: 'center' }}
              />
              <Button
                label="Use a different account"
                icon="account"
                onPress={() => {
                  setFound(null);
                  setToken('');
                }}
                style={{ marginTop: 10, alignSelf: 'stretch', justifyContent: 'center' }}
              />
            </>
          ) : (
            <>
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
                returnKeyType="go"
                onSubmitEditing={useToken ? undefined : signIn}
                accessibilityLabel="Home Assistant address"
                style={inputStyle}
              />
              <T v="caption" style={{ marginTop: 6 }}>
                {address.trim() ? tryText(address) : 'Leave the port off and port 8123, then port 80, are tried.'}
              </T>

              {useToken && (
                <>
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
                    onSubmitEditing={connectWithToken}
                    accessibilityLabel="Access token"
                    style={inputStyle}
                  />
                  <T v="caption" style={{ marginTop: 6 }}>
                    In Home Assistant: your profile → Security → Long-lived access tokens → Create token. Unlike signing in, a token has to be replaced when it expires.
                  </T>
                </>
              )}

              {error && (
                <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginTop: 16, padding: 12, borderRadius: 14, backgroundColor: 'rgba(255,69,58,0.14)' }}>
                  <Icon name="wifiOff" size={18} color={colors.red} />
                  <T v="caption" style={{ flex: 1, color: p.text }}>{error}</T>
                </View>
              )}

              {useToken ? (
                <Button
                  label={busy === 'token' ? 'Connecting…' : 'Connect'}
                  kind="primary"
                  icon="check"
                  loading={busy === 'token'}
                  disabled={!!busy || !address.trim() || !token.trim()}
                  onPress={connectWithToken}
                  style={{ marginTop: 20, alignSelf: 'stretch', justifyContent: 'center' }}
                />
              ) : (
                <Button
                  label={busy === 'signin' ? 'Signing in…' : 'Sign in with Home Assistant'}
                  kind="primary"
                  icon="account"
                  loading={busy === 'signin'}
                  disabled={!!busy || !address.trim()}
                  onPress={signIn}
                  accessibilityHint="Opens your Home Assistant's login page"
                  style={{ marginTop: 20, alignSelf: 'stretch', justifyContent: 'center' }}
                />
              )}
              <Pressable
                onPress={() => {
                  setUseToken((v) => !v);
                  setError(null);
                }}
                accessibilityRole="button"
                style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center', marginTop: 6 }}>
                <T v="caption" style={{ color: p.text, fontWeight: '600', textDecorationLine: 'underline' }}>
                  {useToken ? 'Sign in with Home Assistant instead' : 'Advanced: use a long-lived access token'}
                </T>
              </Pressable>
              {demoHouseAvailable && (
                <Button
                  label="Explore the demo house instead"
                  icon="sparkles"
                  onPress={() => update({ demoMode: true, onboarded: true })}
                  style={{ marginTop: 6, alignSelf: 'stretch', justifyContent: 'center' }}
                />
              )}
            </>
          )}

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
