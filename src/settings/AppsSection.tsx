import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Platform, TextInput, View } from 'react-native';

import { APPS_GUIDE_URL } from '@/apps/guide';
import { iconForMdi, useHaPanels } from '@/apps/haPanels';
import { parseManifest, type AppManifest, type InstalledApp } from '@/apps/manifest';
import { AppIcon } from '@/apps/AppIcon';
import { Button, Segmented, Spinner, T, Toggle } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { QrCode } from '@/components/QrCode';
import { Card, Row } from '@/components/SettingsKit';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useInputStyle } from '@/sheets/EntityPicker';
import { appHref, panelHref } from '@/shell/AppShell';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

/** Plain-language list of what an app is asking for. */
function PermissionList({ m }: { m: AppManifest }) {
  const p = usePalette();
  const items = [
    m.permissions.entities.length ? `See ${m.permissions.entities.join(', ')}` : 'See no devices',
    m.permissions.services.length ? `Control them with ${m.permissions.services.join(', ')}` : 'Control nothing (read-only)',
    m.permissions.cameras ? 'Open cameras full screen' : null,
  ].filter(Boolean) as string[];
  return (
    <View style={{ gap: 6 }}>
      {items.map((t) => (
        <View key={t} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <Icon name="shield" size={16} color={p.iconDim} />
          <T v="caption" style={{ flex: 1, fontSize: 13.5 }}>{t}</T>
        </View>
      ))}
    </View>
  );
}

function AddApp({ onInstall }: { onInstall: (a: InstalledApp) => void }) {
  const p = usePalette();
  const inputStyle = useInputStyle();
  const [how, setHow] = useState<'url' | 'json'>('url');
  const [url, setUrl] = useState('');
  const [json, setJson] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [review, setReview] = useState<{ manifest: AppManifest; source?: string } | null>(null);

  const check = async () => {
    setErrors([]);
    setReview(null);
    setBusy(true);
    try {
      let raw: unknown;
      let base: string | undefined;
      if (how === 'url') {
        base = url.trim();
        const res = await fetch(base);
        if (!res.ok) throw new Error(`The server answered ${res.status}`);
        raw = await res.json();
      } else {
        raw = JSON.parse(json);
      }
      const r = parseManifest(raw, base);
      if (r.ok) setReview({ manifest: r.manifest, source: base });
      else setErrors(r.errors);
    } catch (e) {
      setErrors([e instanceof Error ? e.message : "Couldn't read that manifest"]);
    } finally {
      setBusy(false);
    }
  };

  if (review) {
    const m = review.manifest;
    return (
      <View style={{ gap: 12, padding: 14, borderRadius: 18, backgroundColor: p.surfaceSoft, borderWidth: 1, borderColor: p.border }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <AppIcon app={{ manifest: m, installedAt: '', showAsTab: false }} />
          <View style={{ flex: 1 }}>
            <T v="heading">{m.name}</T>
            <T v="caption">{[m.author && `by ${m.author}`, `v${m.version}`, m.modes.join(' · ')].filter(Boolean).join(' · ')}</T>
          </View>
        </View>
        {m.description ? <T v="body" style={{ fontWeight: '500' }}>{m.description}</T> : null}
        <T v="section">This app will be able to</T>
        <PermissionList m={m} />
        <T v="caption">It can&apos;t see or change anything else. You can remove it any time.</T>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label="Install" kind="primary" icon="check" onPress={() => onInstall({ manifest: m, source: review.source, installedAt: new Date().toISOString(), showAsTab: m.modes.includes('tab') })} />
          <Button label="Cancel" onPress={() => setReview(null)} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      <Segmented<'url' | 'json'>
        value={how}
        onChange={setHow}
        options={[
          { value: 'url', label: 'From a link' },
          { value: 'json', label: 'Paste manifest' },
        ]}
      />
      {how === 'url' ? (
        <TextInput
          value={url}
          onChangeText={setUrl}
          placeholder="http://homeassistant.local:8123/local/glass-apps/my-app/glasshouse-app.json"
          placeholderTextColor={p.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={inputStyle}
          accessibilityLabel="Manifest link"
        />
      ) : (
        <TextInput
          value={json}
          onChangeText={setJson}
          placeholder='{"manifestVersion": 1, "id": "com.example.app", …}'
          placeholderTextColor={p.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          multiline
          style={[inputStyle, { minHeight: 120, paddingTop: 12, textAlignVertical: 'top', fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) }]}
          accessibilityLabel="Manifest JSON"
        />
      )}
      {errors.length > 0 && (
        <View style={{ gap: 4 }} accessibilityLiveRegion="polite">
          {errors.map((e) => (
            <T key={e} v="caption" style={{ color: colors.red }}>• {e}</T>
          ))}
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Button label="Check app" icon="check" loading={busy} disabled={busy || (how === 'url' ? !url.trim() : !json.trim())} onPress={check} />
        {busy && <Spinner />}
      </View>
    </View>
  );
}

export function AppsSection() {
  const { settings, update } = useSettings();
  const { panels, loading } = useHaPanels();
  const { isPhone } = useLayoutMetrics();
  const p = usePalette();
  const [confirm, setConfirm] = useState<string | null>(null);
  const apps = settings.externalApps;
  const pinned = (path: string) => settings.pinnedPanels.some((x) => x.urlPath === path);

  const install = (a: InstalledApp) =>
    update({
      externalApps: [...apps.filter((x) => x.manifest.id !== a.manifest.id), a],
      hiddenTabs: settings.hiddenTabs.filter((h) => h !== appHref(a.manifest.id)),
    });
  const tryExample = () => {
    const base = `${window.location.origin}/examples/hello-glass/glasshouse-app.json`;
    fetch(base)
      .then((r) => r.json())
      .then((raw) => {
        const r = parseManifest(raw, base);
        if (r.ok) install({ manifest: r.manifest, source: base, installedAt: new Date().toISOString(), showAsTab: true });
      })
      .catch(() => {});
  };

  return (
    <>
      <Card title="Home Assistant panels">
        <T v="caption" style={{ fontSize: 13.5, marginBottom: 4 }}>
          Pin dashboards, Energy, Map or add-ons like Frigate and Node-RED as tabs. They open full page and signed in, like Home Assistant itself.
          {isPhone ? ' On phones they live in the Apps tab; pinned tabs appear in the side rail on tablets and wall displays.' : ''}
        </T>
        {loading ? <Spinner style={{ marginVertical: 12 }} /> : panels.length === 0 && <T v="caption">Connect to Home Assistant to see its panels.</T>}
        {panels.map((panel, i) => (
          <Row
            key={panel.urlPath}
            first={i === 0}
            title={panel.title}
            hint={`/${panel.urlPath}`}
            right={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Icon name={iconForMdi(panel.icon)} size={18} color={p.iconDim} />
                <Toggle
                  label={`Pin ${panel.title} as a tab`}
                  value={pinned(panel.urlPath)}
                  onChange={(v) =>
                    update({
                      pinnedPanels: v
                        ? [...settings.pinnedPanels, { urlPath: panel.urlPath, title: panel.title, icon: panel.icon }]
                        : settings.pinnedPanels.filter((x) => x.urlPath !== panel.urlPath),
                      // turning a panel on always shows its tab, even if that tab was hidden before
                      ...(v ? { hiddenTabs: settings.hiddenTabs.filter((h) => h !== panelHref(panel.urlPath)) } : {}),
                    })
                  }
                />
              </View>
            }
          />
        ))}
      </Card>

      <Card title="Installed apps">
        {apps.length === 0 && <T v="caption">No apps yet.</T>}
        {apps.map((a, i) => (
          <View key={a.manifest.id} style={{ paddingVertical: 12, gap: 10, borderTopWidth: i ? 1 : 0, borderTopColor: p.divider }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <AppIcon app={a} size={44} />
              <View style={{ flex: 1 }}>
                <T v="body">{a.manifest.name}</T>
                <T v="caption" numberOfLines={1}>{[a.manifest.author && `by ${a.manifest.author}`, `v${a.manifest.version}`].filter(Boolean).join(' · ')}</T>
              </View>
            </View>
            <PermissionList m={a.manifest} />
            {a.manifest.modes.includes('tab') && (
              <Row
                first
                title="Show as a tab"
                hint={isPhone ? 'On tablets and wall displays' : undefined}
                right={
                  <Toggle
                    value={a.showAsTab}
                    onChange={(v) =>
                      update({
                        externalApps: apps.map((x) => (x.manifest.id === a.manifest.id ? { ...x, showAsTab: v } : x)),
                        ...(v ? { hiddenTabs: settings.hiddenTabs.filter((h) => h !== appHref(a.manifest.id)) } : {}),
                      })
                    }
                  />
                }
              />
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {a.source && <Button label="Update" icon="refresh" onPress={() => fetch(a.source!).then((r) => r.json()).then((raw) => { const r = parseManifest(raw, a.source); if (r.ok) install({ ...a, manifest: r.manifest }); }).catch(() => {})} />}
              <Button
                label={confirm === a.manifest.id ? 'Tap again to remove' : 'Remove'}
                kind={confirm === a.manifest.id ? 'danger' : 'glass'}
                icon="trash"
                onPress={() => {
                  if (confirm !== a.manifest.id) return setConfirm(a.manifest.id);
                  update({ externalApps: apps.filter((x) => x.manifest.id !== a.manifest.id) });
                  setConfirm(null);
                }}
              />
            </View>
          </View>
        ))}
      </Card>

      <Card title="How to add an app">
        <View style={{ flexDirection: isPhone ? 'column' : 'row', gap: 20, alignItems: isPhone ? 'stretch' : 'flex-start' }}>
          <View style={{ flex: isPhone ? undefined : 1, gap: 10 }}>
            <T v="caption" style={{ fontSize: 13.5 }}>For apps made for Glass House that live outside Home Assistant&apos;s sidebar (Home Assistant panels above need no setup):</T>
            {[
              ['Get the app’s folder', 'Download it from the developer and unzip it. It contains glasshouse-app.json.'],
              ['Copy it into Home Assistant', 'Put it in /config/www/glass-apps/<name>/ with the Samba share, Studio Code Server or File editor add-on. Restart Home Assistant once if www is new.'],
              ['Copy its link', 'http://<your Home Assistant>:8123/local/glass-apps/<name>/glasshouse-app.json'],
              ['Add it below', 'Paste the link under “Add an app”, tap Check app, review what it can do, then Install.'],
              ['Place it', 'Show it as a tab, add it to a dashboard as an App widget, or open it from the Apps tab.'],
            ].map(([title, body], i) => (
              <View key={title} style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.blueStrong, alignItems: 'center', justifyContent: 'center' }}>
                  <T v="label" style={{ color: '#fff' }} maxFontSizeMultiplier={1.3}>{String(i + 1)}</T>
                </View>
                <View style={{ flex: 1 }}>
                  <T v="body">{title}</T>
                  <T v="caption" style={{ fontSize: 13.5 }}>{body}</T>
                </View>
              </View>
            ))}
          </View>
          <View style={{ alignItems: 'center', gap: 10, width: isPhone ? undefined : 200 }}>
            <QrCode value={APPS_GUIDE_URL} size={isPhone ? 150 : 176} label="QR code for the illustrated guide to adding apps" />
            <T v="caption" style={{ textAlign: 'center' }}>Scan with your phone for the illustrated guide, with troubleshooting</T>
            <Button label="Open the guide" icon="external" onPress={() => WebBrowser.openBrowserAsync(APPS_GUIDE_URL).catch(() => {})} />
          </View>
        </View>
      </Card>

      <Card title="Add an app">
        <AddApp onInstall={install} />
      </Card>

      <Card title="Build your own">
        <T v="caption" style={{ fontSize: 13.5 }}>
          A Glass House app is a small website plus a glasshouse-app.json manifest and the glasshouse-sdk.js script. The developer guide (docs/EXTERNAL_APPS.md in the Glass House repository, linked from the illustrated guide) covers the manifest, permissions, the SDK and design rules.
        </T>
        {Platform.OS === 'web' && (
          <Button label="Install the example app" icon="sparkles" onPress={tryExample} style={{ alignSelf: 'flex-start', marginTop: 12 }} />
        )}
      </Card>
    </>
  );
}
