import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { credentialsProblem, isEmail, MIN_PASSWORD } from '@/account/logic';
import { Button, Segmented, T } from '@/components/controls';
import { Glass } from '@/components/Glass';
import { Icon, type IconName } from '@/components/Icon';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useInputStyle } from '@/sheets/EntityPicker';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

type Mode = 'signIn' | 'create' | 'code';

/**
 * Sign in to a Haus Marks account (Supabase) before linking Home Assistant. Shown first on
 * builds with accounts turned on. The demo house never needs an account.
 */
export function SignIn() {
  const account = useAccount();
  const { update } = useSettings();
  const { insets, isPhone } = useLayoutMetrics();
  const p = usePalette();
  const inputStyle = useInputStyle();
  const [mode, setMode] = useState<Mode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);

  const switchMode = (m: Mode) => {
    setMode(m);
    setNotice(null);
    setCodeSent(false);
    setCode('');
  };

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const submit = () =>
    run(async () => {
      if (mode === 'code') {
        if (!isEmail(email)) return setNotice({ kind: 'error', text: 'Enter your email address.' });
        if (!codeSent) {
          const r = await account.sendCode(email);
          if (!r.ok) return setNotice({ kind: 'error', text: r.error });
          setCodeSent(true);
          return setNotice({ kind: 'info', text: `We emailed a sign-in code to ${email.trim()}. Enter it below.` });
        }
        const r = await account.verifyCode(email, code);
        if (!r.ok) setNotice({ kind: 'error', text: r.error });
        return;
      }
      const problem = credentialsProblem(email, password, mode === 'create');
      if (problem) return setNotice({ kind: 'error', text: problem });
      if (mode === 'signIn') {
        const r = await account.signIn(email, password);
        if (!r.ok) setNotice({ kind: 'error', text: r.error });
        return;
      }
      const r = await account.signUp(email, password);
      if (!r.ok) return setNotice({ kind: 'error', text: r.error });
      if (r.needsConfirm) {
        setMode('signIn');
        setNotice({ kind: 'info', text: `Almost done: open the link we emailed to ${email.trim()}, then sign in here.` });
      }
    });

  const label =
    mode === 'signIn' ? 'Sign in' : mode === 'create' ? 'Create account' : codeSent ? 'Sign in with code' : 'Email me a code';
  const busyLabel = mode === 'create' ? 'Creating account…' : mode === 'code' && !codeSent ? 'Sending…' : 'Signing in…';
  const canSubmit = !busy && email.trim() !== '' && (mode === 'code' ? !codeSent || code.trim().length >= 6 : password !== '');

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
            <Icon name="account" size={30} color="#fff" />
          </View>
          <T v="hero">{mode === 'create' ? 'Create your account' : 'Sign in to Haus Marks'}</T>
          <T v="caption" style={{ fontSize: 14, marginTop: 6, marginBottom: 20 }}>
            Your account keeps your Home Assistant connection, so your other phones and tablets connect when you sign in.
          </T>

          {mode !== 'code' && (
            <Segmented<Mode>
              value={mode}
              onChange={switchMode}
              options={[
                { value: 'signIn', label: 'Sign in' },
                { value: 'create', label: 'New account' },
              ]}
            />
          )}

          <T v="section" style={{ marginTop: 18, marginBottom: 6 }}>Email</T>
          <TextInput
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              setNotice(null);
              if (codeSent) setCodeSent(false);
            }}
            placeholder="you@example.com"
            placeholderTextColor={p.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            keyboardType="email-address"
            returnKeyType="next"
            accessibilityLabel="Email"
            style={inputStyle}
          />

          {mode !== 'code' ? (
            <>
              <T v="section" style={{ marginTop: 16, marginBottom: 6 }}>Password</T>
              <TextInput
                value={password}
                onChangeText={(t) => {
                  setPassword(t);
                  setNotice(null);
                }}
                placeholder={mode === 'create' ? `At least ${MIN_PASSWORD} characters` : 'Password'}
                placeholderTextColor={p.placeholder}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                textContentType={mode === 'create' ? 'newPassword' : 'password'}
                secureTextEntry
                returnKeyType="go"
                onSubmitEditing={submit}
                accessibilityLabel="Password"
                style={inputStyle}
              />
            </>
          ) : codeSent ? (
            <>
              <T v="section" style={{ marginTop: 16, marginBottom: 6 }}>Code from the email</T>
              <TextInput
                value={code}
                onChangeText={(t) => {
                  setCode(t.replace(/\D/g, ''));
                  setNotice(null);
                }}
                placeholder="123456"
                placeholderTextColor={p.placeholder}
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                keyboardType="number-pad"
                maxLength={10}
                returnKeyType="go"
                onSubmitEditing={submit}
                accessibilityLabel="Sign-in code"
                style={inputStyle}
              />
            </>
          ) : (
            <T v="caption" style={{ marginTop: 8 }}>
              We will email you a one-time code. After signing in you can set a new password in Settings → Account.
            </T>
          )}

          {notice && <Notice kind={notice.kind} text={notice.text} />}

          <Button
            label={busy ? busyLabel : label}
            kind="primary"
            icon={mode === 'code' && !codeSent ? 'mail' : 'check'}
            loading={busy}
            disabled={!canSubmit}
            onPress={submit}
            style={{ marginTop: 20, alignSelf: 'stretch', justifyContent: 'center' }}
          />
          {mode === 'signIn' && (
            <Button label="Forgot password? Email me a code" icon="key" onPress={() => switchMode('code')} style={{ marginTop: 10, alignSelf: 'stretch', justifyContent: 'center' }} />
          )}
          {mode === 'code' && (
            <Button label="Back to sign in" icon="chevronLeft" onPress={() => switchMode('signIn')} style={{ marginTop: 10, alignSelf: 'stretch', justifyContent: 'center' }} />
          )}
          <Button
            label="Explore the demo house instead"
            icon="sparkles"
            onPress={() => update({ demoMode: true, onboarded: true })}
            style={{ marginTop: 10, alignSelf: 'stretch', justifyContent: 'center' }}
          />
        </Glass>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Notice({ kind, text }: { kind: 'error' | 'info'; text: string }) {
  const p = usePalette();
  const icon: IconName = kind === 'error' ? 'x' : 'mail';
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row',
        gap: 10,
        alignItems: 'flex-start',
        marginTop: 16,
        padding: 12,
        borderRadius: 14,
        backgroundColor: kind === 'error' ? 'rgba(255,69,58,0.14)' : 'rgba(10,132,255,0.14)',
      }}>
      <Icon name={icon} size={18} color={kind === 'error' ? colors.red : colors.blue} />
      <T v="caption" style={{ flex: 1, color: p.text }}>{text}</T>
    </View>
  );
}
