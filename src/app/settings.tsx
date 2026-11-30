import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, TextInput, View } from 'react-native';

import { PresetGradient } from '@/components/Background';
import { Button, IconButton, Segmented, Slider, Spinner, T, Toggle } from '@/components/controls';
import { Glass } from '@/components/Glass';
import { Icon, type IconName } from '@/components/Icon';
import { Divider } from '@/components/rows';
import { PageTitle, Screen } from '@/components/Screen';
import { normalizeHaAddress, testConnection, useHass } from '@/ha/HomeAssistantProvider';
import { BREAKPOINTS, MAX_COLUMNS, MIN_COLUMNS, type Breakpoint } from '@/layout/engine';
import { breakpointLabel, useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useInputStyle } from '@/sheets/EntityPicker';
import { useDashboards } from '@/state/dashboards';
import { useSettings, type Orientation } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { backgroundPresets, colors, type GlassStyle, type ThemeMode } from '@/theme';

type SectionId = 'ha' | 'appearance' | 'display' | 'touch' | 'dashboards' | 'about';

const SECTIONS: { id: SectionId; label: string; icon: IconName; hint: string }[] = [
  { id: 'ha', label: 'Home Assistant', icon: 'home', hint: 'Server and access token' },
  { id: 'appearance', label: 'Appearance', icon: 'image', hint: 'Background and glass' },
  { id: 'display', label: 'Display & app', icon: 'expand', hint: 'Fullscreen, keep awake, screensaver' },
  { id: 'touch', label: 'Touch & gestures', icon: 'zap', hint: 'Editing, haptics, swipes' },
  { id: 'dashboards', label: 'Dashboards & layout', icon: 'grid', hint: 'Pages and saved layouts' },
  { id: 'about', label: 'About', icon: 'bell', hint: 'Version and source' },
];

/* ---------- building blocks ---------- */

function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <Glass radius={26} style={{ padding: 20, marginBottom: 16 }}>
      {title && <T v="heading" style={{ marginBottom: 12 }}>{title}</T>}
      {children}
    </Glass>
  );
}

function Row({ title, hint, right, first }: { title: string; hint?: string; right: ReactNode; first?: boolean }) {
  return (
    <>
      {!first && <Divider />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 10 }}>
        <View style={{ flex: 1 }}>
          <T v="body">{title}</T>
          {hint && <T v="caption" style={{ marginTop: 2 }}>{hint}</T>}
        </View>
        {right}
      </View>
    </>
  );
}

/* ---------- sections ---------- */

function HomeAssistantSection() {
  const { settings, update } = useSettings();
  const { status, error, reconnect } = useHass();
  const p = usePalette();
  const inputStyle = useInputStyle();
  const [url, setUrl] = useState(settings.haUrl);
  const [token, setToken] = useState(settings.haToken);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const normalized = normalizeHaAddress(url);
  const statusText = {
    demo: 'Demo mode (sample house)',
    unconfigured: 'Not set up',
    connecting: 'Connecting…',
    connected: 'Connected',
    error: 'Not connected',
  }[status];
  const statusColor = { demo: colors.blue, unconfigured: p.textFaint, connecting: colors.orange, connected: colors.green, error: colors.red }[status];

  const connect = async () => {
    setTesting(true);
    setTestError(null);
    const res = await testConnection(normalized, token.trim());
    setTesting(false);
    if (!res.ok) {
      setTestError(res.error);
      return;
    }
    update({ haUrl: normalized, haToken: token.trim(), demoMode: false, onboarded: true });
  };

  return (
    <>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {status === 'connecting' ? <Spinner size="small" /> : <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: statusColor }} />}
          <T v="body" style={{ flex: 1 }}>{statusText}</T>
          {status === 'error' && <Button label="Retry" icon="refresh" onPress={reconnect} />}
        </View>
        {status !== 'demo' && settings.haUrl ? <T v="caption" style={{ marginTop: 6 }}>{settings.haUrl}</T> : null}
        {error && status === 'error' && <T v="caption" style={{ marginTop: 8, color: colors.red }}>{error}</T>}
      </Card>
      <Card title="Server">
        <T v="section" style={{ marginBottom: 6 }}>IP address or hostname</T>
        <TextInput
          value={url}
          onChangeText={setUrl}
          placeholder="192.168.1.50 or homeassistant.local"
          placeholderTextColor={p.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={inputStyle}
        />
        {url.trim() !== '' && normalized !== url.trim() && <T v="caption" style={{ marginTop: 6 }}>Will connect to {normalized}</T>}
        <T v="section" style={{ marginTop: 14, marginBottom: 6 }}>Long-lived access token</T>
        <TextInput
          value={token}
          onChangeText={setToken}
          placeholder="Paste token"
          placeholderTextColor={p.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          style={inputStyle}
        />
        <T v="caption" style={{ marginTop: 8 }}>
          In Home Assistant open your profile → Security → Long-lived access tokens → Create token.
        </T>
        {testError && <T v="caption" style={{ marginTop: 10, color: colors.red }}>{testError}</T>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
          <Button
            label={testing ? 'Connecting…' : 'Connect'}
            kind="primary"
            icon="check"
            loading={testing}
            disabled={testing || !url.trim() || !token.trim()}
            onPress={connect}
          />
          {status !== 'demo' && <Button label="Use demo house" onPress={() => update({ demoMode: true, onboarded: true })} />}
        </View>
      </Card>
    </>
  );
}

function AppearanceSection() {
  const { settings, update } = useSettings();
  const p = usePalette();
  const pick = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    if (res.canceled || !res.assets?.[0]) return;
    let uri = res.assets[0].uri;
    if (Platform.OS !== 'web') {
      // copy out of the picker's temporary cache so the background survives restarts
      try {
        const dest = new File(Paths.document, `background-${Date.now()}.jpg`);
        await new File(uri).copy(dest);
        uri = dest.uri;
      } catch {
        // keep the original uri
      }
    }
    update({ customBackgroundUri: uri, customBackgrounds: [uri, ...settings.customBackgrounds.filter((u) => u !== uri)].slice(0, 8) });
  };

  return (
    <>
      <Card title="Theme">
        <Segmented<ThemeMode>
          value={settings.theme}
          onChange={(v) => update({ theme: v })}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
        <T v="caption" style={{ marginTop: 8 }}>System follows your device&apos;s light or dark setting.</T>
      </Card>
      <Card title="Background">
        <T v="section" style={{ marginBottom: 10 }}>Presets</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {backgroundPresets.map((preset) => {
            const on = !settings.customBackgroundUri && settings.backgroundId === preset.id;
            return (
              <Pressable
                key={preset.id}
                accessibilityLabel={`${preset.name} background`}
                onPress={() => update({ backgroundId: preset.id, customBackgroundUri: null })}
                style={{ width: 110, height: 84, borderRadius: 16, overflow: 'hidden', borderWidth: on ? 3 : 2, borderColor: on ? p.text : p.border }}>
                <PresetGradient preset={preset} width={110} height={84} />
                <T v="label" style={{ position: 'absolute', left: 10, bottom: 8, fontSize: 11.5, color: '#fff' }}>{preset.name}</T>
              </Pressable>
            );
          })}
        </View>
        <T v="section" style={{ marginTop: 18, marginBottom: 10 }}>Custom</T>
        <Pressable
          onPress={pick}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, borderWidth: 2, borderStyle: 'dashed', borderColor: p.dashed, backgroundColor: p.surfaceSoft }}>
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: p.bubbleIdle, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="upload" size={20} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="body">Upload image</T>
            <T v="caption">Choose a photo from this device</T>
          </View>
        </Pressable>
        {settings.customBackgrounds.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, marginTop: 12 }}>
            {settings.customBackgrounds.map((u) => (
              <Pressable
                key={u}
                onPress={() => update({ customBackgroundUri: u })}
                onLongPress={() =>
                  update({
                    customBackgrounds: settings.customBackgrounds.filter((x) => x !== u),
                    customBackgroundUri: settings.customBackgroundUri === u ? null : settings.customBackgroundUri,
                  })
                }
                style={{ width: 84, height: 64, borderRadius: 12, overflow: 'hidden', borderWidth: settings.customBackgroundUri === u ? 3 : 1, borderColor: p.text }}>
                <Image source={{ uri: u }} style={{ flex: 1 }} contentFit="cover" />
              </Pressable>
            ))}
          </ScrollView>
        )}
        {settings.customBackgrounds.length > 0 && <T v="caption" style={{ marginTop: 6 }}>Press and hold a photo to remove it.</T>}
        <Row
          first
          title="Blur"
          hint={settings.customBackgroundUri ? undefined : 'Applies to photo backgrounds'}
          right={<Slider value={settings.backgroundBlur / 30} onCommit={(v) => update({ backgroundBlur: Math.round(v * 30) })} color={p.text} style={{ width: 180 }} />}
        />
        <Row
          title="Dim"
          right={<Slider value={settings.backgroundDim / 0.8} onCommit={(v) => update({ backgroundDim: Math.round(v * 80) / 100 })} color={p.text} style={{ width: 180 }} />}
        />
      </Card>
      <Card title="Glass">
        <Segmented<GlassStyle>
          value={settings.glassStyle}
          onChange={(v) => update({ glassStyle: v })}
          options={[
            { value: 'clear', label: 'Clear' },
            { value: 'regular', label: 'Regular' },
            { value: 'frosted', label: 'Frosted' },
            { value: 'tinted', label: 'Tinted' },
          ]}
        />
        <Row
          title="Reduce transparency"
          hint="Solid tiles for readability on busy photos"
          right={<Toggle value={settings.reduceTransparency} onChange={(v) => update({ reduceTransparency: v })} />}
        />
      </Card>
    </>
  );
}

function DisplaySection() {
  const { settings, update } = useSettings();
  return (
    <Card title="Display & app">
      <Row
        first
        title="Open fullscreen on launch"
        hint="Hides the status and navigation bars. Swipe in from the screen edge to show them briefly."
        right={<Toggle value={settings.fullscreen} onChange={(v) => update({ fullscreen: v })} />}
      />
      <Row
        title="Keep screen awake"
        hint="Stops the device from sleeping while the app is open"
        right={<Toggle value={settings.keepAwake} onChange={(v) => update({ keepAwake: v })} />}
      />
      <Row
        title="Screensaver when idle"
        hint="Dims to a clock and weather"
        right={
          <Segmented<string>
            style={{ width: 230 }}
            value={String(settings.screensaverMinutes)}
            onChange={(v) => update({ screensaverMinutes: Number(v) })}
            options={[
              { value: '0', label: 'Off' },
              { value: '1', label: '1m' },
              { value: '5', label: '5m' },
              { value: '15', label: '15m' },
            ]}
          />
        }
      />
      <Row
        title="Orientation"
        right={
          <Segmented<Orientation>
            style={{ width: 250 }}
            value={settings.orientation}
            onChange={(v) => update({ orientation: v })}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'landscape', label: 'Landscape' },
              { value: 'portrait', label: 'Portrait' },
            ]}
          />
        }
      />
    </Card>
  );
}

function TouchSection() {
  const { settings, update } = useSettings();
  return (
    <Card title="Touch & gestures">
      <Row
        first
        title="Press and hold to edit layout"
        hint="Hold on empty space on a dashboard to start editing"
        right={<Toggle value={settings.longPressToEdit} onChange={(v) => update({ longPressToEdit: v })} />}
      />
      <Row title="Haptic feedback" right={<Toggle value={settings.haptics} onChange={(v) => update({ haptics: v })} />} />
      <Row
        title="Swipe between dashboards"
        right={<Toggle value={settings.swipeDashboards} onChange={(v) => update({ swipeDashboards: v })} />}
      />
      <Row
        title="Large touch targets"
        hint="Bigger navigation buttons and switches"
        right={<Toggle value={settings.largeTouchTargets} onChange={(v) => update({ largeTouchTargets: v })} />}
      />
    </Card>
  );
}

function DashboardsSection() {
  const { dashboards, active, setActive, addDashboard, renameDashboard, removeDashboard, resetLayout } = useDashboards();
  const { settings, update } = useSettings();
  const [name, setName] = useState('');
  const p = usePalette();
  const inputStyle = useInputStyle();
  return (
    <>
      <Card title="Grid columns">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 52 }}>
            <T v="heading">{settings.columns}</T>
            <T v="caption">columns</T>
          </View>
          <Slider
            style={{ flex: 1 }}
            value={(settings.columns - MIN_COLUMNS) / (MAX_COLUMNS - MIN_COLUMNS)}
            onCommit={(v) => update({ columns: Math.round(v * (MAX_COLUMNS - MIN_COLUMNS)) + MIN_COLUMNS })}
          />
        </View>
        <T v="caption" style={{ marginTop: 8 }}>
          Applies to phone, tablet, and wall dashboards.
        </T>
      </Card>
      <Card title="Dashboards">
        {dashboards.map((d, i) => (
          <View key={d.id}>
            {i > 0 && <Divider />}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
              <Pressable onPress={() => setActive(d.id)} hitSlop={8}>
                <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: p.text, alignItems: 'center', justifyContent: 'center' }}>
                  {d.id === active.id && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.text }} />}
                </View>
              </Pressable>
              <TextInput value={d.name} onChangeText={(t) => renameDashboard(d.id, t)} style={[inputStyle, { flex: 1 }]} />
              {dashboards.length > 1 && <IconButton icon="trash" size={40} onPress={() => removeDashboard(d.id)} accessibilityLabel={`Delete ${d.name}`} />}
            </View>
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <TextInput value={name} onChangeText={setName} placeholder="New dashboard name" placeholderTextColor={p.placeholder} style={[inputStyle, { flex: 1 }]} />
          <Button
            label="Add"
            icon="plus"
            kind="primary"
            onPress={() => {
              if (!name.trim()) return;
              addDashboard(name.trim());
              setName('');
            }}
          />
        </View>
      </Card>
      <Card title={`Layouts · ${active.name}`}>
        <T v="caption" style={{ marginBottom: 6 }}>
          Each screen size keeps its own arrangement. Phone and tablet follow the wall layout until you edit them.
        </T>
        {BREAKPOINTS.map((bp: Breakpoint, i) => (
          <Row
            key={bp}
            first={i === 0}
            title={breakpointLabel[bp]}
            hint={bp === 'wall' ? 'Source layout' : active.layouts[bp] ? 'Customized' : 'Following wall layout'}
            right={<Button label="Reset" onPress={() => resetLayout(bp)} />}
          />
        ))}
      </Card>
    </>
  );
}

function AboutSection() {
  return (
    <Card title="Glass House">
      <T v="caption">Version {Constants.expoConfig?.version ?? 'dev'}</T>
      <T v="caption" style={{ marginTop: 6 }}>
        A touch-first Home Assistant dashboard for Android phones, tablets and wall displays.
      </T>
      <T v="caption" style={{ marginTop: 6 }}>github.com/amarks07/HomeAssistantApp</T>
    </Card>
  );
}

const CONTENT: Record<SectionId, () => ReactNode> = {
  ha: HomeAssistantSection,
  appearance: AppearanceSection,
  display: DisplaySection,
  touch: TouchSection,
  dashboards: DashboardsSection,
  about: AboutSection,
};

export default function SettingsScreen() {
  const { isPhone } = useLayoutMetrics();
  const p = usePalette();
  const [section, setSection] = useState<SectionId | null>(isPhone ? null : 'appearance');

  const nav = (
    <View style={{ gap: 8 }}>
      {SECTIONS.map((s) => {
        const on = s.id === section;
        return (
          <Pressable key={s.id} onPress={() => setSection(s.id)}>
            <Glass active={on} radius={18} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, minHeight: 60 }}>
              <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={s.icon} size={22} color={on ? p.onActive : p.icon} />
              </View>
              <View style={{ flex: 1 }}>
                <T v="body" dark={on}>{s.label}</T>
                {isPhone && <T v="caption">{s.hint}</T>}
              </View>
              {isPhone && <Icon name="chevronRight" size={20} color={p.iconDim} />}
            </Glass>
          </Pressable>
        );
      })}
    </View>
  );

  if (isPhone) {
    const Content = section ? CONTENT[section] : null;
    const meta = SECTIONS.find((s) => s.id === section);
    return (
      <Screen>
        {Content && meta ? (
          <>
            <PageTitle title={meta.label} right={<IconButton icon="chevronLeft" onPress={() => setSection(null)} accessibilityLabel="Back" />} />
            <Content />
          </>
        ) : (
          <>
            <PageTitle title="Settings" />
            {nav}
          </>
        )}
      </Screen>
    );
  }

  const Content = CONTENT[section ?? 'appearance'];
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <View style={{ width: 320 }}>
        <Screen>
          <PageTitle title="Settings" />
          {nav}
        </Screen>
      </View>
      <View style={{ flex: 1 }}>
        <Screen>
          <PageTitle title={SECTIONS.find((s) => s.id === section)?.label ?? ''} subtitle="Applies to this device" />
          <Content />
        </Screen>
      </View>
    </View>
  );
}
