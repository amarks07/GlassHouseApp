import { useLocalSearchParams } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { BackHandler, Linking, Platform, Pressable, View } from 'react-native';
import { TextInput } from '@/components/TextInput';
import { ScrollView } from 'react-native-gesture-handler';

import { PresetGradient } from '@/components/Background';
import { useConfirm } from '@/components/Confirm';
import { Button, Chip, IconButton, Segmented, Slider, Spinner, T, Toggle } from '@/components/controls';
import { Enter } from '@/components/Enter';
import { Glass } from '@/components/Glass';
import { Icon, type IconName } from '@/components/Icon';
import { PageTitle, Screen } from '@/components/Screen';
import { Divider } from '@/components/rows';
import { Card, Row } from '@/components/SettingsKit';
import { AlertsSection } from '@/settings/AlertsSection';
import { PeopleSection } from '@/settings/PeopleSection';
import { ClimateSection } from '@/settings/ClimateSection';
import { RemoteAddressField } from '@/presence/PhonePresenceRows';
import { worksAway } from '@/presence/presence';
import { RecordingsSection } from '@/settings/RecordingsSection';
import { RelayDoorsSection } from '@/settings/RelayDoorsSection';
import { SlideshowSection } from '@/settings/SlideshowSection';
import { AerialSection } from '@/settings/AerialSection';
import { AppsSection } from '@/settings/AppsSection';
import { useAccount } from '@/account/AccountProvider';
import { HaUserCard } from '@/shell/HaUserCard';
import { tokenDaysLeft, tokenExpiryText, TOKEN_WARN_DAYS } from '@/ha/token';
import {
  geofenceSupported,
  hasGeofencePermission,
  loadGarageLog,
  requestGeofencePermission,
  type GarageLogEntry,
} from '@/automation/garage';
import { CALENDAR_COLORS, useCalendars } from '@/calendar/useCalendar';
import { nameOf, relativeTime } from '@/ha/format';
import { findConnection, useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { BREAKPOINTS, MAX_COLUMNS, MIN_COLUMNS, type Breakpoint } from '@/layout/engine';
import { breakpointLabel, useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useInputStyle } from '@/sheets/EntityPicker';
import { useVisibleTabs } from '@/shell/AppShell';
import { requestSleep } from '@/shell/Screensaver';
import { useDashboards } from '@/state/dashboards';
import { useSettings, type Orientation } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { backgroundPresets, colors, type GlassStyle, type ThemeMode } from '@/theme';
import { checkForUpdate, currentVersion, installUpdate, openReleaseNotes, updatesSupported, useUpdateState } from '@/update/useUpdateCheck';

type SectionId = 'recordings' | 'ha' | 'apps' | 'alerts' | 'people' | 'climate' | 'doors' | 'garage' | 'calendar' | 'display' | 'touch' | 'dashboards' | 'about';

/** old section links (before Tabs joined Apps and Appearance joined Display) */
const SECTION_ALIASES: Record<string, SectionId> = { tabs: 'apps', appearance: 'display' };

const SECTIONS: { id: SectionId; label: string; icon: IconName; hint: string }[] = [
  { id: 'ha', label: 'Home Assistant', icon: 'home', hint: 'Who is signed in, sign out' },
  { id: 'apps', label: 'Apps & tabs', icon: 'puzzle', hint: 'Tabs, Home Assistant panels and apps, and their order' },
  { id: 'alerts', label: 'Pop-ups & chimes', icon: 'bell', hint: 'Doorbell camera, appliance alerts, welcome chime' },
  { id: 'people', label: 'People & home hub', icon: 'users', hint: "Each person's look and Home dashboard, the home hub, faces" },
  { id: 'climate', label: 'Thermostats', icon: 'thermo', hint: 'Schedules and which options each thermostat offers' },
  { id: 'doors', label: 'Doors & gates', icon: 'garage', hint: 'Garage doors and gates run by relays and sensors' },
  { id: 'garage', label: 'Garage automation', icon: 'pin', hint: 'Open and close by location' },
  { id: 'calendar', label: 'Calendars', icon: 'calendar', hint: 'Names, colors and who is who' },
  { id: 'recordings', label: 'Recordings', icon: 'film', hint: 'Camera recordings, saving and deleting' },
  { id: 'display', label: 'Display & app', icon: 'image', hint: 'Background, glass, fullscreen, screensaver' },
  { id: 'touch', label: 'Touch & gestures', icon: 'zap', hint: 'Editing, haptics, swipes' },
  { id: 'dashboards', label: 'Dashboards & layout', icon: 'grid', hint: 'Pages and saved layouts' },
  { id: 'about', label: 'About', icon: 'sparkles', hint: 'Version, updates and source' },
];

/* ---------- building blocks ---------- */

/* ---------- sections ---------- */

function HomeAssistantSection() {
  const { settings, update } = useSettings();
  const { status, error, reconnect, haUser } = useHass();
  const account = useAccount();
  const confirm = useConfirm();
  const p = usePalette();
  const inputStyle = useInputStyle();
  const [token, setToken] = useState('');
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  // decided once when the page opens (no Date.now() during render)
  const [now] = useState(() => new Date());
  const expiry = settings.haAuth ? null : tokenExpiryText(settings.haToken, now);
  const daysLeft = settings.haAuth ? null : tokenDaysLeft(settings.haToken, now);
  const statusText = {
    demo: 'Demo mode (sample house)',
    unconfigured: 'Not set up',
    connecting: 'Connecting…',
    connected: 'Connected',
    error: 'Not connected',
  }[status];
  const statusColor = { demo: colors.blue, unconfigured: p.textFaint, connecting: colors.orange, connected: colors.green, error: colors.red }[status];

  const signOut = async () => {
    const ok = await confirm({
      title: haUser ? `Sign out ${haUser.name}?` : 'Sign out of Home Assistant?',
      message: 'This device signs out of Home Assistant and goes back to the sign-in screen. Your settings stay saved for next time.',
      confirmLabel: 'Sign out',
      icon: 'logOut',
    });
    if (ok) await account.signOut();
  };

  const replaceToken = async () => {
    setTesting(true);
    setTestError(null);
    const res = await findConnection(settings.haUrl, token.trim());
    setTesting(false);
    if (!res.ok) {
      setTestError(res.error);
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
    setToken('');
    update({ haUrl: res.url, haToken: token.trim(), haAuth: null });
  };

  return (
    <>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {status === 'connecting' ? <Spinner size="small" /> : <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: statusColor }} />}
          <T v="body" style={{ flex: 1 }}>{statusText}</T>
          {status === 'error' && <Button label="Retry" icon="refresh" onPress={reconnect} />}
        </View>
        {status !== 'demo' && settings.haUrl && !haUser ? <T v="caption" style={{ marginTop: 6 }}>{settings.haUrl}</T> : null}
        {error && status === 'error' && <T v="caption" style={{ marginTop: 8, color: colors.red }}>{error}</T>}
        {haUser ? (
          <View style={{ marginTop: 14 }}>
            <T v="section" style={{ marginBottom: 8 }}>Signed in as</T>
            <HaUserCard user={haUser} server={settings.haUrl} />
          </View>
        ) : null}
        {account.enabled && status !== 'demo' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }} accessibilityLiveRegion="polite">
            {account.syncing ? <Spinner size="small" /> : null}
            <T v="caption" style={account.syncError ? { color: colors.red, flex: 1 } : { flex: 1 }}>
              {account.syncing
                ? "Opening your home's saved settings…"
                : account.syncError
                  ? account.syncError
                  : account.userId
                    ? 'Settings and dashboards are shared with everyone in your home. Your own look and Home dashboard stay yours (People & home hub).'
                    : 'Settings are shared with your home once you are connected.'}
            </T>
          </View>
        ) : null}
        {status !== 'demo' && settings.haUrl ? (
          <View style={{ flexDirection: 'row', marginTop: 14 }}>
            <Button label="Sign out" icon="logOut" kind="danger" onPress={signOut} />
          </View>
        ) : null}
      </Card>
      {settings.haAuth ? (
        <Card title="Sign-in">
          <T v="caption">
            {'Signed in through Home Assistant\u2019s login page. Access renews itself; it only ends when you sign out here or remove Haus Marks under your Home Assistant profile → Security → Refresh tokens.'}
          </T>
        </Card>
      ) : settings.haUrl ? (
        <Card title="Access token">
          {expiry ? (
            <T v="caption" style={{ marginBottom: 10, color: daysLeft !== null && daysLeft <= TOKEN_WARN_DAYS ? colors.red : undefined }}>
              {expiry}
              {daysLeft !== null && daysLeft <= TOKEN_WARN_DAYS ? '. Paste a new token below before then, or sign out and sign in with Home Assistant instead.' : ''}
            </T>
          ) : null}
          <T v="section" style={{ marginBottom: 6 }}>Replace the long-lived access token</T>
          <TextInput
            value={token}
            onChangeText={(t) => {
              setToken(t);
              setTestError(null);
            }}
            placeholder="Paste a new token"
            placeholderTextColor={p.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            accessibilityLabel="New access token"
            style={inputStyle}
          />
          <T v="caption" style={{ marginTop: 8 }}>
            In Home Assistant open your profile → Security → Long-lived access tokens → Create token.
          </T>
          {testError && <T v="caption" style={{ marginTop: 10, color: colors.red }}>{testError}</T>}
          <View style={{ flexDirection: 'row', marginTop: 16 }}>
            <Button label={testing ? 'Checking…' : 'Use new token'} kind="primary" icon="check" loading={testing} disabled={testing || !token.trim()} onPress={replaceToken} />
          </View>
        </Card>
      ) : null}
      {/* only needed when the server address above works on the home network only */}
      {(!worksAway(settings.haUrl) || !!settings.haRemoteUrl) && (
        <Card title="Away from home">
          <T v="caption" style={{ marginBottom: 8 }}>
            Optional: the https address that reaches Home Assistant from anywhere (DuckDNS, your own domain or Home Assistant Cloud). Phones use it to report when you leave. Not needed if the server address above already works away from home.
          </T>
          <RemoteAddressField />
        </Card>
      )}
    </>
  );
}

function AppearanceSection() {
  const { settings, update, raw, activePersonId } = useSettings();
  const whose = activePersonId ? raw.people[activePersonId]?.name : undefined;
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
      {whose ? (
        <T v="caption" style={{ marginBottom: 12, fontSize: 13.5 }}>
          {activePersonId === raw.accountPersonId ? 'Your' : `${whose}'s`} theme, background and glass. Everyone in the home keeps their own; the rest of the settings are shared.
        </T>
      ) : null}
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
          right={<Slider a11yLabel="Background blur" value={settings.backgroundBlur / 30} onCommit={(v) => update({ backgroundBlur: Math.round(v * 30) })} color={p.text} style={{ width: 180 }} />}
        />
        <Row
          title="Dim"
          right={<Slider a11yLabel="Background dim" value={settings.backgroundDim / 0.8} onCommit={(v) => update({ backgroundDim: Math.round(v * 80) / 100 })} color={p.text} style={{ width: 180 }} />}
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
          title="Minimized glass"
          hint="Borderless frosted glass: no edge line, heavier frost and a soft shadow, instead of the liquid edge."
          right={<Toggle value={settings.minimizedGlass} onChange={(v) => update({ minimizedGlass: v })} />}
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
  const wakeTabs = useVisibleTabs().filter((t) => t.href !== '/settings');
  const { isPhone } = useLayoutMetrics();
  return (
    <>
    <AppearanceSection />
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
        title="Live camera tiles"
        hint="Camera tiles play live video instead of refreshing snapshots. Uses Reolink's lighter Fluent stream when available, and pauses when the tiles aren't on screen."
        right={<Toggle value={settings.liveCameras} onChange={(v) => update({ liveCameras: v })} />}
      />
      <Row
        title="Screensaver when idle"
        hint={settings.screensaverStyle === 'photos' ? 'Shows your photos as a slideshow' : settings.screensaverStyle === 'aerial' ? 'Plays Apple-style Aerial videos' : 'Dims to a clock and weather'}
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
      {settings.screensaverMinutes > 0 && (
        <Row
          title="Screensaver style"
          right={
            <Segmented<'clock' | 'photos' | 'aerial'>
              style={{ width: 280 }}
              value={settings.screensaverStyle}
              onChange={(v) => update({ screensaverStyle: v })}
              options={[
                { value: 'clock', label: 'Clock' },
                { value: 'photos', label: 'Photos' },
                { value: 'aerial', label: 'Aerial' },
              ]}
            />
          }
        />
      )}
      {settings.screensaverMinutes > 0 && (
        <Row
          stack
          title="Weather effects"
          hint="Rain, snow or a thunderstorm (rain with lightning flashes) behind the screensaver when it's coming down outside. Calmed to a still picture with reduce motion."
          right={
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel="Weather effects">
                {(
                  [
                    ['off', 'Off'],
                    ['auto', 'Match the weather'],
                    ['rain', 'Rain'],
                    ['snow', 'Snow'],
                    ['storm', 'Thunderstorm'],
                  ] as const
                ).map(([v, label]) => (
                  <Chip key={v} label={label} active={settings.weatherFx === v} onPress={() => update({ weatherFx: v })} />
                ))}
              </View>
              {settings.weatherFx !== 'off' && <Button label="Preview screensaver" icon="play" onPress={requestSleep} style={{ alignSelf: 'flex-start' }} />}
            </View>
          }
        />
      )}
      {settings.screensaverMinutes > 0 && (
        <Row
          title="Wake when someone walks up"
          hint="No tap needed. Uses the camera or sensor chosen in Pop-ups & chimes."
          right={<Toggle value={settings.wakeOnApproach} onChange={(v) => update({ wakeOnApproach: v })} />}
        />
      )}
      {settings.screensaverMinutes > 0 && (
        <Row
          stack
          title="When the screen wakes, show"
          hint="Pick a screen to open every time it wakes, or stay on whatever was showing"
          right={
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
              {[{ href: '', label: 'Where I left off' }, ...wakeTabs].map((t) => (
                <Chip key={t.href || 'stay'} label={t.label} active={settings.wakeScreen === t.href} onPress={() => update({ wakeScreen: t.href })} />
              ))}
            </View>
          }
        />
      )}
      {isPhone ? (
        <Row title="Orientation" hint="Phones stay upright. Turn the phone sideways while viewing a camera for a bigger picture." right={null} />
      ) : (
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
      )}
    </Card>
    {settings.screensaverMinutes > 0 && settings.screensaverStyle === 'photos' && <SlideshowSection />}
    {settings.screensaverMinutes > 0 && settings.screensaverStyle === 'aerial' && <AerialSection />}
    </>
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
  const confirm = useConfirm();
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
            a11yLabel="Grid columns"
            style={{ flex: 1 }}
            value={(settings.columns - MIN_COLUMNS) / (MAX_COLUMNS - MIN_COLUMNS)}
            onCommit={(v) => update({ columns: Math.round(v * (MAX_COLUMNS - MIN_COLUMNS)) + MIN_COLUMNS })}
          />
        </View>
        <T v="caption" style={{ marginTop: 8 }}>
          Applies to tablets and wall displays (phones always use 2). Your layout scales to fill the new width.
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
              {dashboards.length > 1 && (
                <IconButton
                  icon="trash"
                  size={40}
                  onPress={async () => {
                    if (await confirm({ title: `Delete "${d.name}"?`, message: 'Its widgets and layouts are deleted too. This can\'t be undone.', confirmLabel: 'Delete dashboard' })) removeDashboard(d.id);
                  }}
                  accessibilityLabel={`Delete ${d.name}`}
                />
              )}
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
            right={
              <Button
                label="Reset"
                onPress={async () => {
                  if (await confirm({ title: `Reset the ${breakpointLabel[bp].toLowerCase()} layout?`, message: bp === 'wall' ? `"${active.name}" goes back to its starting layout.` : `"${active.name}" on this screen size goes back to following the wall layout. Your arrangement here is lost.`, confirmLabel: 'Reset layout', icon: 'refresh' })) resetLayout(bp);
                }}
              />
            }
          />
        ))}
      </Card>
    </>
  );
}

function AboutSection() {
  return (
    <>
      <Card title="Haus Marks">
        <T v="caption">Version {currentVersion}</T>
        <T v="caption" style={{ marginTop: 6 }}>
          A touch-first Home Assistant dashboard for Android phones, tablets and wall displays.
        </T>
        <T v="caption" style={{ marginTop: 6 }}>github.com/amarks07/GlassHouseApp</T>
      </Card>
      <UpdatesCard />
    </>
  );
}

function UpdatesCard() {
  const { status, latest, checkedAt } = useUpdateState();
  if (!updatesSupported) {
    return (
      <Card title="Updates" index={2}>
        <T v="caption">This is a development build, so it doesn&apos;t check for updates.</T>
      </Card>
    );
  }
  const web = Platform.OS === 'web';
  const line = {
    idle: 'Not checked yet',
    checking: 'Checking…',
    current: 'You have the latest version',
    available: web ? 'A new version is ready' : `Version ${latest?.version ?? ''} is available`,
    offline: "Couldn't check: no internet connection",
    error: "Couldn't check right now. Try again later.",
  }[status];
  return (
    <Card title="Updates" index={2}>
      <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
        {status === 'checking' ? <Spinner /> : <Icon name={status === 'available' ? 'sparkles' : status === 'offline' ? 'wifiOff' : 'check'} size={20} />}
        <View style={{ flex: 1 }}>
          <T v="body">{line}</T>
          {checkedAt !== null && status !== 'checking' && <T v="caption">Checked {relativeTime(new Date(checkedAt).toISOString())}</T>}
        </View>
      </View>
      {status === 'available' && latest?.notes ? (
        <T v="caption" style={{ marginTop: 8 }}>{latest.notes}</T>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
        {status === 'available' ? (
          <>
            <Button kind="primary" icon={web ? 'refresh' : 'download'} label={web ? 'Reload' : 'Download and install'} onPress={installUpdate} />
            {!web && <Button icon="external" label="What's new" onPress={openReleaseNotes} />}
          </>
        ) : (
          <Button icon="refresh" label="Check for updates" loading={status === 'checking'} onPress={() => void checkForUpdate()} />
        )}
      </View>
      <T v="caption" style={{ marginTop: 12 }}>
        {web
          ? 'Haus Marks checks every few hours and offers a reload when a new version is published.'
          : 'Haus Marks checks every few hours. Updates download in your browser and install over this version, so your settings stay. Android may ask you to allow installs from your browser once.'}
      </T>
    </Card>
  );
}

function GarageSection() {
  const { settings, update } = useSettings();
  const entities = useAllEntities();
  const p = usePalette();
  const { isPhone } = useLayoutMetrics();
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<'perm' | 'here' | null>(null);
  const [permitted, setPermitted] = useState<boolean | null>(null);
  const [log, setLog] = useState<GarageLogEntry[]>([]);

  const covers = Object.values(entities).filter(
    (e) => e.entity_id.startsWith('cover.') && ['garage', 'gate', 'door', undefined].includes(e.attributes.device_class as string | undefined),
  );
  const zone = entities['zone.home'];
  const home = settings.garageAutoHome;
  const usingZone =
    !!zone && !!home && Math.abs(home.latitude - Number(zone.attributes.latitude)) < 1e-6 && Math.abs(home.longitude - Number(zone.attributes.longitude)) < 1e-6;

  useEffect(() => {
    let alive = true;
    hasGeofencePermission().then((ok) => alive && setPermitted(ok));
    loadGarageLog().then((l) => alive && setLog(l));
    return () => {
      alive = false;
    };
  }, [settings.garageAutoEnabled]);

  if (!geofenceSupported) {
    return (
      <Card>
        <T v="body">Available in the phone app</T>
        <T v="caption" style={{ marginTop: 6 }}>
          Garage automation uses your phone&apos;s GPS, so set it up from Haus Marks on your Android phone.
        </T>
      </Card>
    );
  }

  const enable = async (on: boolean) => {
    setProblem(null);
    if (!on) return update({ garageAutoEnabled: false });
    setBusy('perm');
    const err = await requestGeofencePermission();
    setBusy(null);
    setPermitted(!err);
    if (err) return setProblem(err);
    const patch: Partial<typeof settings> = { garageAutoEnabled: true };
    if (!home && zone) patch.garageAutoHome = { latitude: Number(zone.attributes.latitude), longitude: Number(zone.attributes.longitude) };
    update(patch);
  };

  const useHere = async () => {
    setProblem(null);
    setBusy('here');
    try {
      const fg = await Location.requestForegroundPermissionsAsync();
      if (fg.status !== 'granted') throw new Error('Location permission was denied.');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      update({ garageAutoHome: { latitude: pos.coords.latitude, longitude: pos.coords.longitude } });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't get your location.");
    } finally {
      setBusy(null);
    }
  };

  const doors = settings.garageAutoEntities;
  const toggleDoor = (id: string) => update({ garageAutoEntities: doors.includes(id) ? doors.filter((d) => d !== id) : [...doors, id] });
  const ready = settings.garageAutoEnabled && doors.length > 0 && !!home && permitted;

  return (
    <>
      <Card>
        <Row
          first
          title="Open and close the garage by location"
          hint="Works in the background, even when the app is closed. Needs location set to “Allow all the time”."
          right={busy === 'perm' ? <Spinner /> : <Toggle label="Open and close the garage by location" value={settings.garageAutoEnabled} onChange={enable} />}
        />
        {settings.garageAutoEnabled && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ready ? colors.green : colors.orange }} />
            <T v="caption" style={{ flex: 1 }}>
              {ready
                ? `Watching a ${settings.garageAutoRadius} m circle around home`
                : !permitted
                  ? 'Background location is not allowed'
                  : doors.length === 0
                    ? 'Choose which garage door to control below'
                    : 'Set your home location below'}
            </T>
          </View>
        )}
        {problem && <T v="caption" style={{ marginTop: 10, color: colors.red }}>{problem}</T>}
        {settings.garageAutoEnabled && permitted === false && (
          <Button label="Open app settings" icon="settings" onPress={() => Linking.openSettings()} style={{ marginTop: 12, alignSelf: 'flex-start' }} />
        )}
      </Card>

      <Card title="Which garage doors?">
        {covers.length === 0 ? (
          <T v="caption">No garage doors found in Home Assistant.</T>
        ) : (
          <>
            <T v="caption" style={{ marginBottom: 10 }}>
              Choose the door{covers.length > 1 ? 's' : ''} this phone should open and close. Nothing happens until you pick at least one.
            </T>
            {covers.map((c, i) => (
              <Row
                key={c.entity_id}
                first={i === 0}
                title={nameOf(c)}
                hint={`${c.entity_id} · ${c.state}`}
                right={<Toggle value={doors.includes(c.entity_id)} onChange={() => toggleDoor(c.entity_id)} />}
              />
            ))}
          </>
        )}
      </Card>

      <Card title="Home location">
        <T v="caption" style={{ marginBottom: 10 }}>
          {home
            ? `${usingZone ? 'Home Assistant home zone' : 'Custom location'} · ${home.latitude.toFixed(5)}, ${home.longitude.toFixed(5)}`
            : 'Not set yet'}
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {zone && (
            <Button
              label="Use Home Assistant home"
              icon="home"
              kind={usingZone ? 'white' : 'glass'}
              onPress={() => update({ garageAutoHome: { latitude: Number(zone.attributes.latitude), longitude: Number(zone.attributes.longitude) } })}
            />
          )}
          <Button label="Use my current location" icon="zap" loading={busy === 'here'} onPress={useHere} />
        </View>
        <Row
          title="Trigger distance"
          stack={isPhone}
          hint="Bigger circles trigger earlier when driving in"
          right={
            <Segmented<string>
              style={isPhone ? undefined : { width: 230 }}
              value={String(settings.garageAutoRadius)}
              onChange={(v) => update({ garageAutoRadius: Number(v) })}
              options={[
                { value: '100', label: '100 m' },
                { value: '150', label: '150 m' },
                { value: '250', label: '250 m' },
                { value: '400', label: '400 m' },
              ]}
            />
          }
        />
      </Card>

      <Card title="Behavior">
        <Row first title="Open when I arrive" right={<Toggle value={settings.garageAutoOpen} onChange={(v) => update({ garageAutoOpen: v })} />} />
        <Row title="Close when I leave" hint="Only if it's open" right={<Toggle value={settings.garageAutoClose} onChange={(v) => update({ garageAutoClose: v })} />} />
        <Row
          title="Away for at least"
          stack={isPhone}
          hint="Arriving only opens the door after you've been gone this long, so GPS drift at home can't open it"
          right={
            <Segmented<string>
              style={isPhone ? undefined : { width: 230 }}
              value={String(settings.garageAutoMinAway)}
              onChange={(v) => update({ garageAutoMinAway: Number(v) })}
              options={[
                { value: '2', label: '2m' },
                { value: '5', label: '5m' },
                { value: '10', label: '10m' },
                { value: '30', label: '30m' },
              ]}
            />
          }
        />
      </Card>

      <Card title="Recent activity">
        {log.length === 0 ? (
          <T v="caption">Nothing yet. Arrivals and departures will show up here.</T>
        ) : (
          log.slice(0, 6).map((l, i) => (
            <View key={l.at} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: p.divider }}>
              <Icon name={l.event === 'arrive' ? 'home' : 'external'} size={18} color={l.ok ? p.icon : colors.red} />
              <View style={{ flex: 1 }}>
                <T v="body">{l.event === 'arrive' ? 'Arrived home' : 'Left home'}</T>
                <T v="caption">{l.result}</T>
              </View>
              <T v="caption">{relativeTime(new Date(l.at).toISOString())}</T>
            </View>
          ))
        )}
      </Card>
    </>
  );
}


function CalendarSection() {
  const { settings, update } = useSettings();
  const calendars = useCalendars();
  const p = usePalette();
  const inputStyle = useInputStyle();
  const setPref = (id: string, patch: { label?: string; color?: string; hidden?: boolean }) =>
    update({ calendarPrefs: { ...settings.calendarPrefs, [id]: { ...settings.calendarPrefs[id], ...patch } } });

  return (
    <>
      <Card title="Google calendars for everyone">
        <T v="caption" style={{ fontSize: 14 }}>
          Calendars come from Home Assistant. To sync several people&apos;s Google calendars, add the Google Calendar integration once per person in Home
          Assistant (Settings → Devices &amp; services → Add integration → Google Calendar) and sign in with their account. Each of their calendars appears
          below; give it the person&apos;s name and a color. Events you add in Haus Marks are written to Google through Home Assistant.
        </T>
      </Card>
      {calendars.length === 0 ? (
        <Card>
          <T v="caption">No calendars found in Home Assistant yet.</T>
        </Card>
      ) : (
        <Card title="Your calendars">
          {calendars.map((c, i) => (
            <View key={c.id} style={{ paddingVertical: 12, gap: 10, borderTopWidth: i ? 1 : 0, borderTopColor: p.divider }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: c.color }} />
                <View style={{ flex: 1 }}>
                  <T v="body" numberOfLines={1}>{c.haName}</T>
                  <T v="caption" numberOfLines={1}>
                    {c.id}
                    {c.canCreate ? '' : ' · read-only'}
                  </T>
                </View>
                <T v="caption">Show</T>
                <Toggle label={`Show ${c.name}`} value={!c.hidden} onChange={(v) => setPref(c.id, { hidden: !v })} />
              </View>
              <TextInput
                value={settings.calendarPrefs[c.id]?.label ?? ''}
                onChangeText={(t) => setPref(c.id, { label: t })}
                placeholder={`Name shown in the app (e.g. a person's name) — ${c.haName}`}
                placeholderTextColor={p.placeholder}
                style={inputStyle}
              />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {CALENDAR_COLORS.map((col) => (
                  <Pressable
                    key={col}
                    accessibilityLabel={`Color ${col}`}
                    onPress={() => setPref(c.id, { color: col })}
                    style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: col, borderWidth: 3, borderColor: c.color === col ? p.text : 'transparent' }}
                  />
                ))}
              </View>
            </View>
          ))}
        </Card>
      )}
      <Card>
        <Row
          first
          title="Week starts on"
          right={
            <Segmented<string>
              style={{ width: 200 }}
              value={String(settings.calendarWeekStart)}
              onChange={(v) => update({ calendarWeekStart: v === '1' ? 1 : 0 })}
              options={[
                { value: '0', label: 'Sunday' },
                { value: '1', label: 'Monday' },
              ]}
            />
          }
        />
      </Card>
    </>
  );
}


const CONTENT: Record<SectionId, () => ReactNode> = {
  ha: HomeAssistantSection,
  apps: AppsSection,
  alerts: AlertsSection,
  people: PeopleSection,
  climate: ClimateSection,
  doors: RelayDoorsSection,
  garage: GarageSection,
  calendar: CalendarSection,
  display: DisplaySection,
  recordings: RecordingsSection,
  touch: TouchSection,
  dashboards: DashboardsSection,
  about: AboutSection,
};

export default function SettingsScreen() {
  const { isPhone } = useLayoutMetrics();
  const p = usePalette();
  // other screens can deep-link to a section, e.g. /settings?section=apps
  const { section: wanted } = useLocalSearchParams<{ section?: string }>();
  const initial = SECTIONS.find((x) => x.id === (SECTION_ALIASES[wanted ?? ''] ?? wanted))?.id;
  const [section, setSection] = useState<SectionId | null>(initial ?? (isPhone ? null : 'display'));
  const listRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const listY = useRef(0);
  // Android Back inside a settings page goes back to the list (popups on top handle it first)
  useEffect(() => {
    if (!isPhone || section === null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSection(null);
      return true;
    });
    return () => sub.remove();
  }, [isPhone, section]);
  // back on the list: put it back where it was (in case the platform reset it while hidden)
  useEffect(() => {
    if (section !== null) return;
    const y = listY.current;
    const raf = requestAnimationFrame(() => listRef.current?.scrollTo({ y, animated: false }));
    return () => cancelAnimationFrame(raf);
  }, [section]);

  const nav = (
    <View style={{ gap: 8 }}>
      {SECTIONS.map((s, i) => {
        const on = s.id === section;
        return (
          <Enter key={s.id} index={i + 1}>
          <Pressable onPress={() => setSection(s.id)} accessibilityRole="button" accessibilityState={{ selected: on }}>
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
          </Enter>
        );
      })}
    </View>
  );

  if (isPhone) {
    const Content = section ? CONTENT[section] : null;
    const meta = SECTIONS.find((s) => s.id === section);
    // The list and the open page scroll separately: a page always opens at its top, and Back
    // returns to the list where you left it (the list stays mounted underneath, just hidden).
    return (
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1, display: Content ? 'none' : 'flex' }}>
          <Screen scrollRef={listRef} onScrollY={(y) => (listY.current = y)}>
            <PageTitle title="Settings" />
            {nav}
          </Screen>
        </View>
        {Content && meta ? (
          <Screen key={meta.id}>
            <PageTitle title={meta.label} right={<IconButton icon="chevronLeft" onPress={() => setSection(null)} accessibilityLabel="Back" />} />
            <Content />
          </Screen>
        ) : null}
      </View>
    );
  }

  const Content = CONTENT[section ?? 'display'];
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <View style={{ width: 320 }}>
        <Screen>
          <PageTitle title="Settings" />
          {nav}
        </Screen>
      </View>
      <View style={{ flex: 1 }}>
        {/* each page opens at its top */}
        <Screen key={section ?? 'display'}>
          <PageTitle title={SECTIONS.find((s) => s.id === section)?.label ?? ''} subtitle="Applies to this device" />
          <Content />
        </Screen>
      </View>
    </View>
  );
}
