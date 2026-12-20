import { useState } from 'react';
import { View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { useAerials } from '@/aerial/useAerials';
import { Button, Segmented, T, Toggle } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { Card, Row } from '@/components/SettingsKit';
import { useInputStyle } from '@/sheets/EntityPicker';
import { requestSleep } from '@/shell/Screensaver';
import { defaultAerial, useSettings, type AerialSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

const ago = (t: number) => {
  const d = Math.floor((Date.now() - t) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};

export function AerialSection() {
  const { settings, update } = useSettings();
  const p = usePalette();
  const input = useInputStyle();
  const cfg = settings.aerial;
  const set = (patch: Partial<AerialSettings>) => update({ aerial: { ...defaultAerial, ...cfg, ...patch } });
  const aerials = useAerials(true);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState(cfg.feedUrl);

  return (
    <Card title="Aerial videos">
      <T v="caption" style={{ marginBottom: 12 }}>
        Slow, cinematic flyovers of cities, coastlines, oceans and Earth from space — the videos Apple shows on Apple TV and Mac — playing one after
        another with a soft cross-fade, with the place name and your clock on top.
      </T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: p.surfaceSoft }} accessibilityLiveRegion="polite">
        <Icon name={aerials.status === 'error' ? 'x' : 'film'} size={18} color={aerials.status === 'error' ? colors.red : p.iconDim} />
        <T v="body" style={{ flex: 1 }}>
          {aerials.status === 'loading'
            ? 'Getting the video list…'
            : aerials.status === 'error'
              ? aerials.error
              : aerials.catalog
                ? `${aerials.videos.length} videos · checked ${ago(aerials.catalog.at)}`
                : 'Not loaded yet'}
        </T>
        <Button
          label="Check now"
          scale={0.85}
          loading={busy}
          onPress={async () => {
            setBusy(true);
            await aerials.refresh(true);
            setBusy(false);
          }}
        />
      </View>
      {aerials.status === 'ready' && aerials.error ? <T v="caption" style={{ marginTop: 6 }}>Last check failed ({aerials.error}); using the saved list.</T> : null}
      <Row
        first
        title="Check for new videos"
        hint="Apple adds new ones a few times a year; they appear here automatically"
        right={
          <Segmented<'7' | '30'>
            style={{ width: 200 }}
            value={String(cfg.refreshDays) as '7' | '30'}
            onChange={(v) => set({ refreshDays: Number(v) as 7 | 30 })}
            options={[
              { value: '7', label: 'Weekly' },
              { value: '30', label: 'Monthly' },
            ]}
          />
        }
      />
      <Row
        title="Quality"
        hint={cfg.quality === '4k' ? 'Sharper, but several hundred MB per video' : 'Plays everywhere; about 100–200 MB per video'}
        right={
          <Segmented<'1080' | '4k'>
            style={{ width: 180 }}
            value={cfg.quality}
            onChange={(v) => set({ quality: v })}
            options={[
              { value: '1080', label: '1080p' },
              { value: '4k', label: '4K' },
            ]}
          />
        }
      />
      <Row title="Show place names" right={<Toggle value={cfg.showLabels} onChange={(v) => set({ showLabels: v })} />} />
      <Row
        title="Keep videos on this tablet"
        hint="Watched videos are saved so they don’t stream again (Android app)"
        right={<Toggle value={cfg.cacheVideos} onChange={(v) => set({ cacheVideos: v })} />}
      />
      <T v="section" style={{ marginTop: 16 }}>Catalog address (optional)</T>
      <TextInput
        value={url}
        onChangeText={setUrl}
        onBlur={() => set({ feedUrl: url.trim() })}
        placeholder="Leave empty to use Apple’s catalog"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        accessibilityLabel="Aerial catalog address"
        style={[input, { marginTop: 6 }]}
      />
      <T v="caption" style={{ marginTop: 6 }}>
        For a copy of entries.json (or a resources .tar) you host yourself — on your NAS, for example — if Apple moves things.
      </T>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
        <Button label="Preview screensaver" icon="play" onPress={requestSleep} />
      </View>
      <T v="caption" style={{ marginTop: 12 }}>
        Apple doesn&apos;t offer an official API for these. Haus Marks reads the same public catalog the open-source Aerial apps use; the videos belong to
        Apple and are for personal use. If Apple changes its servers, the screensaver falls back to the clock until the catalog is reachable again.
      </T>
    </Card>
  );
}
