import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { APPS_GUIDE_URL } from '@/apps/guide';
import { iconForMdi, useHaPanels } from '@/apps/haPanels';
import { parseManifest, type AppManifest, type InstalledApp } from '@/apps/manifest';
import { AppIcon } from '@/apps/AppIcon';
import { Button, Checkbox, Segmented, Spinner, T } from '@/components/controls';
import { useConfirm } from '@/components/Confirm';
import { Icon } from '@/components/Icon';
import { QrCode } from '@/components/QrCode';
import { Card, Row } from '@/components/SettingsKit';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useInputStyle } from '@/sheets/EntityPicker';
import { Sortable } from '@/components/Sortable';
import { appHref, extraTabs, orderedTabs, panelHref } from '@/shell/AppShell';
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

const KIND_LABEL = (href: string) => (href.startsWith('/panel/') ? 'Home Assistant panel' : href.startsWith('/apps/') ? 'App' : 'Haus Marks');

/**
 * One list for everything that can be a tab: Haus Marks's own pages, Home Assistant panels and
 * installed apps. "On" makes a panel available (in the Apps tab); "Tab" puts it in the tab bar /
 * side rail on this device. Press and hold a row to drag it into order.
 */
function AppsAndTabs({ panels, loading }: { panels: ReturnType<typeof useHaPanels>['panels']; loading: boolean }) {
  const { settings, update } = useSettings();
  const { isPhone } = useLayoutMetrics();
  const p = usePalette();
  const items = orderedTabs(settings.tabOrder, settings.hiddenTabs, extraTabs(settings));
  const setTab = (href: string, show: boolean) =>
    update({ hiddenTabs: show ? settings.hiddenTabs.filter((h) => h !== href) : [...settings.hiddenTabs.filter((h) => h !== href), href] });
  const pin = (panel: { urlPath: string; title: string; icon?: string }, on: boolean) =>
    update({
      pinnedPanels: on
        ? [...settings.pinnedPanels.filter((x) => x.urlPath !== panel.urlPath), { urlPath: panel.urlPath, title: panel.title, icon: panel.icon ?? '' }]
        : settings.pinnedPanels.filter((x) => x.urlPath !== panel.urlPath),
      // turning a panel on always shows its tab, even if that tab was hidden before
      ...(on ? { hiddenTabs: settings.hiddenTabs.filter((h) => h !== panelHref(panel.urlPath)) } : {}),
    });
  const unpinned = panels.filter((x) => !settings.pinnedPanels.some((y) => y.urlPath === x.urlPath));

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 4 }}>
      <T v="section" style={{ flex: 1 }}>Name</T>
      <T v="section" style={{ width: 44, textAlign: 'center' }}>On</T>
      <T v="section" style={{ width: 44, textAlign: 'center' }}>Tab</T>
    </View>
  );

  return (
    <>
      <Card title="Apps & tabs">
        <T v="caption" style={{ marginBottom: 8, fontSize: 13.5 }}>
          Check <T v="caption" style={{ fontWeight: '700' }}>Tab</T> to show something {isPhone ? 'in the tab bar' : 'in the side rail'} on this device; everything that&apos;s on is also in the Apps tab. Press and hold a row, then drag it to reorder. Settings always stays.
        </T>
        {header}
        <Sortable
          data={items.map((t) => t.href)}
          itemHeight={60}
          onReorder={(order) => update({ tabOrder: order })}
          renderItem={(href, { dragging, index, move, canEarlier, canLater }) => {
            const t = items.find((x) => x.href === href)!;
            const panelPath = href.startsWith('/panel/') ? decodeURIComponent(href.slice('/panel/'.length)) : null;
            return (
              <View
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  paddingHorizontal: 4,
                  borderRadius: 14,
                  borderTopWidth: index && !dragging ? 1 : 0,
                  borderTopColor: p.divider,
                  backgroundColor: dragging ? p.surfaceStrong : 'transparent',
                }}>
                <View
                  accessible
                  accessibilityRole="adjustable"
                  accessibilityLabel={`Reorder ${t.label}`}
                  accessibilityValue={{ min: 1, max: items.length, now: index + 1, text: `position ${index + 1} of ${items.length}` }}
                  aria-valuemin={1}
                  aria-valuemax={items.length}
                  aria-valuenow={index + 1}
                  aria-valuetext={`position ${index + 1} of ${items.length}`}
                  accessibilityHint="Press and hold, then drag. Or swipe up or down to move it."
                  accessibilityActions={[...(canEarlier ? [{ name: 'decrement' as const, label: 'Move up' }] : []), ...(canLater ? [{ name: 'increment' as const, label: 'Move down' }] : [])]}
                  onAccessibilityAction={(e) => move(e.nativeEvent.actionName === 'decrement' ? -1 : 1)}
                  style={{ width: 24, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="grid" size={16} color={p.iconDim} />
                </View>
                <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: p.bubbleIdle }}>
                  <Icon name={t.icon} size={19} />
                </View>
                <View style={{ flex: 1 }}>
                  <T v="body" numberOfLines={1}>{t.label}</T>
                  <T v="caption" numberOfLines={1}>{KIND_LABEL(href)}</T>
                </View>
                {panelPath !== null ? (
                  <Checkbox label={`${t.label} on`} value onChange={() => pin({ urlPath: panelPath, title: t.label, icon: '' }, false)} />
                ) : (
                  <View style={{ width: 44 }} />
                )}
                <Checkbox label={`Show ${t.label} as a tab`} value={!t.hidden} disabled={href === '/settings'} onChange={(v) => setTab(href, v)} />
              </View>
            );
          }}
        />
      </Card>

      <Card title="More Home Assistant panels">
        <T v="caption" style={{ fontSize: 13.5, marginBottom: 4 }}>
          Dashboards, Energy, Map or add-ons like Frigate and Node-RED. Turn one on to add it above; they open full page and signed in, like Home Assistant itself.
        </T>
        {loading ? <Spinner style={{ marginVertical: 12 }} /> : panels.length === 0 && <T v="caption">Connect to Home Assistant to see its panels.</T>}
        {!loading && panels.length > 0 && unpinned.length === 0 && <T v="caption">All of Home Assistant&apos;s panels are on.</T>}
        {unpinned.map((panel, i) => (
          <Row
            key={panel.urlPath}
            first={i === 0}
            title={panel.title}
            hint={`/${panel.urlPath}`}
            right={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name={iconForMdi(panel.icon)} size={18} color={p.iconDim} />
                <Checkbox label={`Turn on ${panel.title}`} value={false} onChange={() => pin(panel, true)} />
              </View>
            }
          />
        ))}
      </Card>
    </>
  );
}

export function AppsSection() {
  const { settings, update } = useSettings();
  const { panels, loading } = useHaPanels();
  const { isPhone } = useLayoutMetrics();
  const p = usePalette();
  const confirm = useConfirm();
  const apps = settings.externalApps;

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
      <AppsAndTabs panels={panels} loading={loading} />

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
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {a.source && <Button label="Update" icon="refresh" onPress={() => fetch(a.source!).then((r) => r.json()).then((raw) => { const r = parseManifest(raw, a.source); if (r.ok) install({ ...a, manifest: r.manifest }); }).catch(() => {})} />}
              <Button
                label="Remove"
                icon="trash"
                onPress={async () => {
                  if (await confirm({ title: `Remove ${a.manifest.name}?`, message: 'Its tab and any App widgets showing it go away. You can add it again from its link.', confirmLabel: 'Remove app' }))
                    update({ externalApps: apps.filter((x) => x.manifest.id !== a.manifest.id) });
                }}
              />
            </View>
          </View>
        ))}
      </Card>

      <Card title="How to add an app">
        <View style={{ flexDirection: isPhone ? 'column' : 'row', gap: 20, alignItems: isPhone ? 'stretch' : 'flex-start' }}>
          <View style={{ flex: isPhone ? undefined : 1, gap: 10 }}>
            <T v="caption" style={{ fontSize: 13.5 }}>For apps made for Haus Marks that live outside Home Assistant&apos;s sidebar (Home Assistant panels above need no setup):</T>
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
          A Haus Marks app is a small website plus a glasshouse-app.json manifest and the glasshouse-sdk.js script. The developer guide (docs/EXTERNAL_APPS.md in the Haus Marks repository, linked from the illustrated guide) covers the manifest, permissions, the SDK and design rules.
        </T>
        {Platform.OS === 'web' && (
          <Button label="Install the example app" icon="sparkles" onPress={tryExample} style={{ alignSelf: 'flex-start', marginTop: 12 }} />
        )}
      </Card>
    </>
  );
}
