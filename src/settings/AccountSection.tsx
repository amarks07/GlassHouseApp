import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { MIN_PASSWORD } from '@/account/logic';
import { useConfirm } from '@/components/Confirm';
import { Button, Spinner, T, Toggle } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { Card, Row } from '@/components/SettingsKit';
import { useInputStyle } from '@/sheets/EntityPicker';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

/** Settings → Account: who's signed in, what the account keeps, password, sign out. */
export function AccountSection() {
  const account = useAccount();
  const { settings, update } = useSettings();
  const confirm = useConfirm();
  const p = usePalette();
  const inputStyle = useInputStyle();
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [pwNotice, setPwNotice] = useState<{ ok: boolean; text: string } | null>(null);

  if (!account.email) {
    return (
      <Card title="Not signed in">
        <T v="caption" style={{ marginBottom: 14 }}>
          You are exploring the demo house. Sign in to link your own Home Assistant; your account keeps the connection for your other devices.
        </T>
        <Button label="Sign in or create an account" kind="primary" icon="account" onPress={() => update({ demoMode: false, onboarded: false })} />
      </Card>
    );
  }

  const changePassword = async () => {
    if (password.length < MIN_PASSWORD) {
      setPwNotice({ ok: false, text: `Use at least ${MIN_PASSWORD} characters.` });
      return;
    }
    setSaving(true);
    const r = await account.setPassword(password);
    setSaving(false);
    if (r.ok) {
      setPassword('');
      setPwNotice({ ok: true, text: 'Password changed.' });
    } else setPwNotice({ ok: false, text: r.error });
  };

  const signOut = async () => {
    const ok = await confirm({
      title: 'Sign out of Haus Marks?',
      message: 'This device disconnects from Home Assistant until someone signs in again. Your account keeps the connection for your other devices.',
      confirmLabel: 'Sign out',
      icon: 'logOut',
    });
    if (ok) await account.signOut();
  };

  return (
    <>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon name="account" size={28} color={p.icon} />
          <View style={{ flex: 1 }}>
            <T v="body" numberOfLines={1}>{account.email}</T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }} accessibilityLiveRegion="polite">
              {account.syncing ? <Spinner size="small" /> : null}
              <T v="caption" style={account.syncError ? { color: colors.red } : undefined}>
                {account.syncing
                  ? 'Syncing with your account…'
                  : account.syncError
                    ? `Couldn't sync: ${account.syncError}`
                    : settings.demoMode
                      ? 'Demo house: your own home stays saved in your account'
                      : settings.haUrl
                        ? `Home Assistant saved: ${settings.haUrl}`
                        : 'No Home Assistant linked yet'}
              </T>
            </View>
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
          <Button label="Sign out" icon="logOut" kind="danger" onPress={signOut} />
        </View>
      </Card>

      <Card title="Home Assistant link">
        <Row
          first
          title="Keep the access token in my account"
          hint="New phones and tablets connect as soon as you sign in. Turn off to keep the token only on each device; you'll paste it once per device."
          right={<Toggle value={settings.accountKeepToken} onChange={account.setKeepToken} />}
        />
      </Card>

      <Card title="Password">
        <T v="section" style={{ marginBottom: 6 }}>New password</T>
        <TextInput
          value={password}
          onChangeText={(t) => {
            setPassword(t);
            setPwNotice(null);
          }}
          placeholder={`At least ${MIN_PASSWORD} characters`}
          placeholderTextColor={p.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          secureTextEntry
          onSubmitEditing={changePassword}
          accessibilityLabel="New password"
          style={inputStyle}
        />
        {pwNotice && (
          <T v="caption" accessibilityLiveRegion="polite" style={{ marginTop: 8, color: pwNotice.ok ? colors.green : colors.red }}>
            {pwNotice.text}
          </T>
        )}
        <View style={{ flexDirection: 'row', marginTop: 14 }}>
          <Button label={saving ? 'Saving…' : 'Change password'} icon="key" loading={saving} disabled={saving || password === ''} onPress={changePassword} />
        </View>
      </Card>
    </>
  );
}
