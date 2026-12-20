import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { useAccount } from '@/account/AccountProvider';
import { useConfirm } from '@/components/Confirm';
import { Button, T } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { SignInError, signInWithHomeAssistant } from '@/ha/auth';
import { findConnection, useHass } from '@/ha/HomeAssistantProvider';
import { tokenExpiry } from '@/ha/token';
import { useInputStyle } from '@/sheets/EntityPicker';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

const STEPS = [
  'Open Home Assistant and tap your name (bottom left) to open your profile.',
  'Go to the Security tab, scroll to Long-lived access tokens, and tap Create token.',
  'Name it Haus Marks, copy the token, and paste it below.',
];

/**
 * Home Assistant refused this device's access: a long-lived token expired or was deleted (explains
 * how to make a new one and takes it right here), or a Home Assistant sign-in was revoked (one
 * button signs in again).
 */
export function TokenRenewal() {
  const { haUrl, haUser } = useHass();
  const { settings, update } = useSettings();
  const account = useAccount();
  const confirm = useConfirm();
  const p = usePalette();
  const inputStyle = useInputStyle();
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const exp = tokenExpiry(settings.haToken);
  // no Date.now() during render: decided once when this screen opens
  const [expired] = useState(() => !!exp && exp.getTime() <= Date.now());
  const host = haUrl.replace(/^https?:\/\//, '');

  const signedIn = !!settings.haAuth;

  // signed in through Home Assistant: signing in again is all it takes
  const signInAgain = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const auth = await signInWithHomeAssistant(haUrl);
      if (auth) update({ haAuth: auth, haToken: '' });
    } catch (e) {
      setError(e instanceof SignInError ? e.message : 'Signing in did not finish. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const t = token.trim();
    if (!t || busy) return;
    setBusy(true);
    setError(null);
    const res = await findConnection(haUrl, t);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    if (haUser && res.user && res.user.id !== haUser.id) {
      const ok = await confirm({
        title: `Switch to ${res.user.name}?`,
        message: `This token belongs to ${res.user.name}, not ${haUser.name}. Haus Marks will act as ${res.user.name} in Home Assistant.`,
        confirmLabel: `Use ${res.user.name}`,
        destructive: false,
        icon: 'key',
      });
      if (!ok) return;
    }
    update({ haUrl: res.url, haToken: t, haAuth: null });
  };

  const logOut = async () => {
    const ok = await confirm({
      title: 'Sign out?',
      message: 'This device goes back to the sign-in screen, where you can sign in to a different server or as someone else.',
      confirmLabel: 'Sign out',
      icon: 'logOut',
    });
    if (ok) await account.signOut();
  };

  return (
    <ScrollView style={{ width: '100%' }} contentContainerStyle={{ alignItems: 'center', paddingVertical: 8 }} keyboardShouldPersistTaps="handled">
      <View style={{ width: '100%', maxWidth: 520 }}>
        <View style={{ alignItems: 'center' }}>
          <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: colors.orange, alignItems: 'center', justifyContent: 'center', marginBottom: 22 }}>
            <Icon name="key" size={44} color={colors.dark} />
          </View>
          <T v="hero" style={{ textAlign: 'center', fontSize: 30 }}>
            {signedIn ? 'Sign in to Home Assistant again' : expired ? 'Your access token has expired' : 'Home Assistant needs a new access token'}
          </T>
          <T v="caption" style={{ textAlign: 'center', marginTop: 10, fontSize: 15, lineHeight: 21 }}>
            {signedIn
              ? `${host} ended this device's sign-in${haUser ? ` for ${haUser.name}` : ''} (it was removed under Refresh tokens, or the user changed). Sign in again to carry on; your settings are kept.`
              : expired
              ? `${host} no longer accepts the token this device uses. Make a new one to keep using Haus Marks.`
              : `${host} refused the token this device uses. It may have expired or been deleted in Home Assistant. Make a new one to keep using Haus Marks.`}
          </T>
        </View>

        {signedIn ? (
          <>
            {error && (
              <T v="caption" accessibilityLiveRegion="polite" style={{ marginTop: 16, color: colors.red, textAlign: 'center' }}>
                {error}
              </T>
            )}
            <Button
              label={busy ? 'Signing in…' : 'Sign in again'}
              kind="primary"
              icon="account"
              loading={busy}
              disabled={busy}
              onPress={signInAgain}
              style={{ marginTop: 22, alignSelf: 'stretch', justifyContent: 'center' }}
            />
          </>
        ) : (
          <>
        <View style={{ marginTop: 22, gap: 10 }}>
          {STEPS.map((step, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.blueStrong, alignItems: 'center', justifyContent: 'center' }}>
                <T v="caption" style={{ color: '#fff', fontWeight: '700' }}>{i + 1}</T>
              </View>
              <T v="body" style={{ flex: 1, marginTop: 3 }}>{step}</T>
            </View>
          ))}
        </View>
        <Button
          label="Open my Home Assistant profile"
          icon="external"
          onPress={() => Linking.openURL(`${haUrl}/profile/security`).catch(() => {})}
          style={{ marginTop: 16, alignSelf: 'stretch', justifyContent: 'center' }}
        />

        <T v="section" style={{ marginTop: 22, marginBottom: 6 }}>New long-lived access token</T>
        <TextInput
          value={token}
          onChangeText={(t) => {
            setToken(t);
            setError(null);
          }}
          placeholder="Paste the new token"
          placeholderTextColor={p.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          returnKeyType="go"
          onSubmitEditing={save}
          accessibilityLabel="New access token"
          style={inputStyle}
        />
        {error && (
          <T v="caption" accessibilityLiveRegion="polite" style={{ marginTop: 8, color: colors.red }}>
            {error}
          </T>
        )}
        <Button
          label={busy ? 'Checking…' : 'Use new token'}
          kind="primary"
          icon="check"
          loading={busy}
          disabled={busy || token.trim() === ''}
          onPress={save}
          style={{ marginTop: 16, alignSelf: 'stretch', justifyContent: 'center' }}
        />
          </>
        )}
        <Button label="Sign out" icon="logOut" onPress={logOut} style={{ marginTop: 10, alignSelf: 'stretch', justifyContent: 'center' }} />
      </View>
    </ScrollView>
  );
}
