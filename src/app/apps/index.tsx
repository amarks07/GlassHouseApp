import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { AppIcon } from '@/apps/AppIcon';
import { iconForMdi, useHaPanels } from '@/apps/haPanels';
import type { InstalledApp } from '@/apps/manifest';
import { Button, T } from '@/components/controls';
import { Enter } from '@/components/Enter';
import { Glass } from '@/components/Glass';
import { Icon } from '@/components/Icon';
import { LastRowSpacers } from '@/components/LastRowSpacers';
import { PageTitle, Screen, SectionTitle } from '@/components/Screen';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSheets } from '@/sheets/context';
import { appHref, panelHref } from '@/shell/AppShell';
import { useSettings } from '@/state/settings';
import { colors } from '@/theme';

/** phone: two tiles to a row */
const HALF = { flexBasis: '47%', flexGrow: 1 } as const;

function Tile({ index, label, sub, icon, onPress }: { index: number; label: string; sub: string; icon: React.ReactNode; onPress: () => void }) {
  const { isPhone } = useLayoutMetrics();
  return (
    <Enter index={index} style={isPhone ? HALF : { flexBasis: 200 }}>
      <Pressable onPress={onPress} accessibilityRole="button">
        <Glass radius={24} style={{ padding: 16, minHeight: 132, gap: 10 }}>
          {icon}
          <View style={{ flex: 1 }} />
          <T v="body" numberOfLines={1}>{label}</T>
          <T v="caption" numberOfLines={1}>{sub}</T>
        </Glass>
      </Pressable>
    </Enter>
  );
}

/** Launcher for external apps and Home Assistant panels (the Home Assistant sidebar, inside Haus Marks). */
export default function AppsScreen() {
  const router = useRouter();
  const { isPhone } = useLayoutMetrics();
  const sheets = useSheets();
  const { settings } = useSettings();
  const { panels } = useHaPanels();
  const apps = settings.externalApps;

  const openApp = (a: InstalledApp) => (a.manifest.modes.includes('tab') ? router.navigate(appHref(a.manifest.id) as never) : sheets.open({ kind: 'externalApp', appId: a.manifest.id }));

  return (
    <Screen>
      <PageTitle title="Apps" subtitle="Your apps and Home Assistant panels" right={<Button label="Manage" icon="settings" onPress={() => router.navigate('/settings?section=apps' as never)} />} />
      <SectionTitle>Haus Marks apps</SectionTitle>
      {apps.length === 0 ? (
        <Enter index={1}>
          <Glass radius={22} style={{ padding: 18, gap: 6 }}>
            <T v="body">No apps installed yet</T>
            <T v="caption" style={{ fontSize: 14 }}>Add one in Settings → Apps with the link to its glasshouse-app.json. The guide in docs/EXTERNAL_APPS.md shows how to build your own.</T>
          </Glass>
        </Enter>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {apps.map((a, i) => (
            <Tile key={a.manifest.id} index={i} label={a.manifest.name} sub={a.manifest.author ? `by ${a.manifest.author}` : `v${a.manifest.version}`} icon={<AppIcon app={a} />} onPress={() => openApp(a)} />
          ))}
          {isPhone && <LastRowSpacers count={apps.length} columns={2} style={HALF} />}
        </View>
      )}
      <SectionTitle>Home Assistant</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {panels.map((p, i) => (
          <Tile
            key={p.urlPath}
            index={apps.length + i}
            label={p.title}
            sub={settings.pinnedPanels.some((x) => x.urlPath === p.urlPath) ? 'Pinned as a tab' : 'Opens full page'}
            icon={
              <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={iconForMdi(p.icon)} size={24} color="#fff" />
              </View>
            }
            onPress={() => router.navigate(panelHref(p.urlPath) as never)}
          />
        ))}
        {isPhone && <LastRowSpacers count={panels.length} columns={2} style={HALF} />}
      </View>
    </Screen>
  );
}
