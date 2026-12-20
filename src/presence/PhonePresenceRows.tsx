import { useState } from 'react';
import { accessTokenFor } from '@/ha/auth';
import { View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { Button, T, Toggle } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { Row } from '@/components/SettingsKit';
import { useInputStyle } from '@/sheets/EntityPicker';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { AWAY } from './presence';
import { testRemote, usePhonePresence } from './usePhonePresence';

/** "Address away from home" field with a check (Settings → Home Assistant, and Security). */
export function RemoteAddressField() {
  const { settings, update } = useSettings();
  const p = usePalette();
  const input = useInputStyle();
  const [value, setValue] = useState(settings.haRemoteUrl ?? '');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const check = async () => {
    setChecking(true);
    const problem = await testRemote(value, await accessTokenFor({ ...settings, haUrl: value.trim().replace(/\/+$/, '') }).catch(() => settings.haToken));
    setChecking(false);
    if (problem) setResult({ ok: false, text: problem });
    else {
      update({ haRemoteUrl: value.trim().replace(/\/+$/, '') });
      setResult({ ok: true, text: 'Works — saved.' });
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <TextInput
        value={value}
        onChangeText={(v) => {
          setValue(v);
          setResult(null);
        }}
        placeholder="https://yourname.duckdns.org:8123"
        placeholderTextColor={p.placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        style={input}
        accessibilityLabel="Home Assistant address away from home"
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Button label={checking ? 'Checking…' : 'Check and save'} icon="check" loading={checking} disabled={!value.trim() || checking} onPress={check} />
        {value.trim() === '' && settings.haRemoteUrl ? <Button label="Remove" onPress={() => update({ haRemoteUrl: '' })} /> : null}
        {result ? <T v="caption" style={{ color: result.ok ? colors.green : colors.red, flexShrink: 1 }}>{result.text}</T> : null}
      </View>
    </View>
  );
}

/**
 * Security → Use phone locations: this phone reports home / away to Home Assistant by itself,
 * from a geofence, even with Haus Marks closed. Shown on phones; elsewhere a pointer.
 */
export function PhonePresenceRows() {
  const pr = usePhonePresence();
  const p = usePalette();
  const input = useInputStyle();
  const [owner, setOwner] = useState(pr.settings.owner);

  if (!pr.supported)
    return <Row title="This device" hint="Open Haus Marks on each phone and turn on “Report this phone's location” there. Phones then count here as people." right={<Icon name="phone" size={20} color={p.textDim} />} />;

  const last = pr.log[0];
  const state = pr.entityState === AWAY ? 'away' : pr.entityState === 'home' ? 'home' : null;
  return (
    <>
      <Row
        title="Report this phone's location"
        hint={
          pr.settings.enabled
            ? `Tells Home Assistant when this phone gets home or leaves, even with Haus Marks closed${state ? ` · now ${state}` : ''}.`
            : 'Haus Marks tells Home Assistant when this phone gets home or leaves — no other app needed. Needs location “Allow all the time”.'
        }
        right={pr.settings.enabled ? <Toggle value onChange={pr.disable} /> : null}
      />
      {!pr.settings.enabled && (
        <View style={{ gap: 8, paddingBottom: 10 }}>
          <T v="caption">Whose phone is this?</T>
          <TextInput value={owner} onChangeText={setOwner} placeholder="Your name" placeholderTextColor={p.placeholder} style={input} accessibilityLabel="Whose phone is this" />
          <Button label="Turn on for this phone" kind="primary" icon="pin" loading={pr.busy} disabled={!owner.trim() || pr.busy} onPress={() => pr.enable(owner)} />
          {pr.error ? <T v="caption" style={{ color: colors.red }}>{pr.error}</T> : null}
        </View>
      )}
      {pr.settings.enabled && !pr.remoteUrl && !pr.mainWorksAway && (
        <Row
          stack
          title="Address away from home"
          hint="When you leave, this phone is on mobile data and can't reach your home address. Add the address that works from anywhere (your DuckDNS one) so leaving is reported too."
          right={<RemoteAddressField />}
        />
      )}
      {pr.settings.enabled && last ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
          <Icon name={last.ok ? 'check' : 'refresh'} size={16} color={last.ok ? colors.green : colors.orange} />
          <T v="caption" style={{ flex: 1 }}>{`Last report: ${last.state === AWAY ? 'away' : 'home'} at ${new Date(last.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} — ${last.result}`}</T>
          {!last.ok ? <Button label="Retry" onPress={pr.resend} /> : null}
        </View>
      ) : null}
    </>
  );
}
