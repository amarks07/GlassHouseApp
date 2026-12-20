import { File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { Button, LoadingBlock, Segmented, T, Toggle } from '@/components/controls';
import { useConfirm } from '@/components/Confirm';
import { Icon } from '@/components/Icon';
import { Card, Row } from '@/components/SettingsKit';
import { useHass } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useInputStyle } from '@/sheets/EntityPicker';
import { requestSleep } from '@/shell/Screensaver';
import { fitWithin, haFolders, parseHaBrowse, type HaMediaNode } from '@/slideshow/sources';
import { browseHa, listSlideshow } from '@/slideshow/useSlideshow';
import { defaultSlideshow, useSettings, type SlideshowSettings, type SlideshowSource } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

const WEB = Platform.OS === 'web';
/** web keeps photos in browser storage (a few MB), so they're smaller and fewer */
const MAX_DEVICE_PHOTOS = WEB ? 12 : 300;
const MAX_EDGE = WEB ? 1600 : 2560;

/** Shrink to screen size and keep a copy the slideshow owns (the picker's cache gets cleared). */
async function importPhoto(asset: ImagePicker.ImagePickerAsset): Promise<string> {
  const size = fitWithin(asset.width, asset.height, MAX_EDGE);
  const ctx = ImageManipulator.manipulate(asset.uri);
  if (size) ctx.resize(size);
  const img = await ctx.renderAsync();
  const saved = await img.saveAsync({ format: SaveFormat.JPEG, compress: WEB ? 0.75 : 0.85, base64: WEB });
  if (WEB) return `data:image/jpeg;base64,${saved.base64}`;
  const dest = new File(Paths.document, `slideshow-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`);
  await new File(saved.uri).copy(dest);
  return dest.uri;
}

function deletePhoto(uri: string) {
  if (WEB || !uri.startsWith('file:')) return;
  try {
    new File(uri).delete();
  } catch {
    // already gone
  }
}

export function SlideshowSection() {
  const { settings, update } = useSettings();
  const cfg = settings.slideshow;
  const set = (patch: Partial<SlideshowSettings>) => update({ slideshow: { ...defaultSlideshow, ...cfg, ...patch } });

  return (
    <Card title="Photo slideshow">
      <T v="caption" style={{ marginBottom: 12 }}>
        Shows your own pictures when the screen is idle. Photos change with a slow cross-fade; tap anywhere to wake.
      </T>
      <Segmented<SlideshowSource>
        value={cfg.source}
        onChange={(v) => set({ source: v })}
        options={[
          { value: 'device', label: 'This device' },
          { value: 'ha', label: 'Home Assistant' },
          { value: 'nas', label: 'NAS link' },
        ]}
      />
      <View style={{ height: 14 }} />
      {cfg.source === 'device' && <DevicePhotos cfg={cfg} set={set} />}
      {cfg.source === 'ha' && <HaFolderPicker cfg={cfg} set={set} />}
      {cfg.source === 'nas' && <NasLink cfg={cfg} set={set} />}

      <Row
        title="Change photo every"
        right={
          <Segmented<string>
            style={{ width: 240 }}
            value={String(cfg.intervalSec)}
            onChange={(v) => set({ intervalSec: Number(v) })}
            options={[
              { value: '10', label: '10s' },
              { value: '30', label: '30s' },
              { value: '60', label: '1m' },
              { value: '300', label: '5m' },
            ]}
          />
        }
      />
      <Row
        title="Photo size"
        hint={cfg.fit === 'cover' ? 'Fills the screen; edges may be cropped' : 'Shows the whole photo over a blurred copy'}
        right={
          <Segmented<'cover' | 'contain'>
            style={{ width: 220 }}
            value={cfg.fit}
            onChange={(v) => set({ fit: v })}
            options={[
              { value: 'cover', label: 'Fill' },
              { value: 'contain', label: 'Whole photo' },
            ]}
          />
        }
      />
      <Row title="Shuffle" right={<Toggle value={cfg.shuffle} onChange={(v) => set({ shuffle: v })} />} />
      <Row
        title="Show clock and door status"
        hint="Time, weather and locks along the bottom of the photo"
        right={<Toggle value={cfg.showClock} onChange={(v) => set({ showClock: v })} />}
      />
      <View style={{ height: 8 }} />
      <Button label="Preview screensaver" icon="play" onPress={requestSleep} />
    </Card>
  );
}

type SectionProps = { cfg: SlideshowSettings; set: (p: Partial<SlideshowSettings>) => void };

function DevicePhotos({ cfg, set }: SectionProps) {
  const confirm = useConfirm();
  const p = usePalette();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const room = MAX_DEVICE_PHOTOS - cfg.photos.length;

  const add = async () => {
    setNote(null);
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: Math.max(1, room),
      quality: 1,
    });
    if (res.canceled || !res.assets?.length) return;
    setBusy(true);
    const added: string[] = [];
    let failed = 0;
    for (const a of res.assets.slice(0, room)) {
      try {
        added.push(await importPhoto(a));
      } catch {
        failed++;
      }
    }
    setBusy(false);
    set({ photos: [...cfg.photos, ...added] });
    const skipped = res.assets.length - Math.max(0, room);
    setNote(
      [
        added.length ? `Added ${added.length} photo${added.length === 1 ? '' : 's'}.` : '',
        failed ? `${failed} couldn't be read.` : '',
        skipped > 0 ? `${skipped} skipped — the limit here is ${MAX_DEVICE_PHOTOS}.` : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
  };

  const remove = (uri: string) => {
    deletePhoto(uri);
    set({ photos: cfg.photos.filter((u) => u !== uri) });
  };

  return (
    <View style={{ gap: 12, marginBottom: 6 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {cfg.photos.map((u, i) => (
          <View key={u.slice(-48) + i} style={{ width: 96, height: 72 }}>
            <Image source={{ uri: u }} contentFit="cover" style={{ width: 96, height: 72, borderRadius: 12, backgroundColor: p.track }} accessibilityLabel={`Photo ${i + 1}`} />
            <Pressable
              onPress={() => remove(u)}
              accessibilityRole="button"
              accessibilityLabel={`Remove photo ${i + 1}`}
              hitSlop={8}
              style={{ position: 'absolute', top: -8, right: -8, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.72)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' }}>
              <Icon name="x" size={14} color="#fff" />
            </Pressable>
          </View>
        ))}
        {cfg.photos.length === 0 && <T v="caption">No photos yet.</T>}
      </View>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <Button label={busy ? 'Adding…' : 'Add photos'} icon="plus" kind="primary" loading={busy} disabled={room <= 0} onPress={add} />
        {cfg.photos.length > 0 && (
          <Button
            label="Remove all"
            icon="trash"
            onPress={async () => {
              if (!(await confirm({ title: `Remove all ${cfg.photos.length} photos?`, message: 'They\'re deleted from this device (the originals in your gallery stay).', confirmLabel: 'Remove all' }))) return;
              cfg.photos.forEach(deletePhoto);
              set({ photos: [] });
            }}
          />
        )}
      </View>
      <T v="caption" accessibilityLiveRegion="polite">
        {note ?? `${cfg.photos.length} of ${MAX_DEVICE_PHOTOS} photos. They're resized to screen size and kept on this device only.`}
      </T>
    </View>
  );
}

function HaFolderPicker({ cfg, set }: SectionProps) {
  const p = usePalette();
  const { sendMessage, status } = useHass();
  const demo = status === 'demo';
  const [trail, setTrail] = useState<{ id: string; title: string }[]>([{ id: '', title: 'Media' }]);
  const [node, setNode] = useState<HaMediaNode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const here = trail[trail.length - 1];

  useEffect(() => {
    let alive = true;
    browseHa(sendMessage, demo, here.id)
      .then((n) => alive && (setNode(n), setError(null)))
      .catch((e: unknown) => alive && (setNode(null), setError(e instanceof Error ? e.message : 'Couldn’t open this folder.')));
    return () => {
      alive = false;
    };
  }, [here.id, sendMessage, demo]);

  const folders = node ? haFolders(node) : [];
  const photoCount = node ? parseHaBrowse(node).images.length : 0;
  const chosen = cfg.haFolder && cfg.haFolder === here.id;

  return (
    <View style={{ gap: 10, marginBottom: 6 }}>
      <T v="caption">
        To use a NAS: in Home Assistant open Settings → System → Storage → Add network storage, choose “Media”, and enter
        your NAS share. It then appears here as a folder.
      </T>
      {cfg.haFolder ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="check" size={18} color={colors.green} />
          <T v="body" style={{ flex: 1 }} numberOfLines={1}>
            Using: {cfg.haFolderTitle || cfg.haFolder}
          </T>
        </View>
      ) : null}
      {/* breadcrumbs */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 }} accessibilityRole="toolbar" accessibilityLabel="Folder path">
        {trail.map((t, i) => (
          <View key={t.id + i} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {i > 0 && <Icon name="chevronRight" size={14} color={p.textFaint} />}
            <Pressable
              onPress={() => setTrail(trail.slice(0, i + 1))}
              disabled={i === trail.length - 1}
              accessibilityRole="button"
              accessibilityLabel={`Go to ${t.title}`}
              accessibilityState={{ disabled: i === trail.length - 1 }}
              style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }}>
              <T v="label" style={{ color: i === trail.length - 1 ? p.text : colors.blue }}>{t.title}</T>
            </Pressable>
          </View>
        ))}
      </View>
      <View style={{ borderRadius: 16, backgroundColor: p.surfaceSoft, overflow: 'hidden' }}>
        {!node && !error && <LoadingBlock label="Opening folder" style={{ minHeight: 100 }} />}
        {error && (
          <T v="caption" style={{ padding: 14 }}>
            {error}
          </T>
        )}
        {node && folders.length === 0 && <T v="caption" style={{ padding: 14 }}>No folders inside.</T>}
        {folders.map((f, i) => (
          <Pressable
            key={f.media_content_id}
            onPress={() => setTrail([...trail, { id: f.media_content_id, title: f.title }])}
            accessibilityRole="button"
            accessibilityLabel={`Open ${f.title}`}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              minHeight: 52,
              paddingHorizontal: 14,
              borderTopWidth: i ? 1 : 0,
              borderTopColor: p.border,
              backgroundColor: pressed ? p.surfaceStrong : 'transparent',
            })}>
            <Icon name="grid" size={18} color={p.textDim} />
            <T v="body" style={{ flex: 1 }} numberOfLines={1}>{f.title}</T>
            <Icon name="chevronRight" size={16} color={p.textFaint} />
          </Pressable>
        ))}
      </View>
      {here.id !== '' && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Button
            label={chosen ? 'Using this folder' : 'Use this folder'}
            icon={chosen ? 'check' : 'image'}
            kind={chosen ? 'glass' : 'primary'}
            disabled={!!chosen}
            onPress={() => set({ haFolder: here.id, haFolderTitle: trail.slice(1).map((t) => t.title).join(' / ') })}
          />
          <T v="caption">{photoCount} photo{photoCount === 1 ? '' : 's'} in this folder</T>
        </View>
      )}
      <Row title="Include subfolders" hint="Up to 3 levels deep" right={<Toggle value={cfg.includeSubfolders} onChange={(v) => set({ includeSubfolders: v })} />} first />
    </View>
  );
}

function NasLink({ cfg, set }: SectionProps) {
  const input = useInputStyle();
  const { sendMessage, status } = useHass();
  const { isPhone } = useLayoutMetrics();
  const [test, setTest] = useState<{ busy: boolean; msg?: string; ok?: boolean }>({ busy: false });
  // typed values are kept locally and saved on blur so each keystroke doesn't rewrite settings
  const [url, setUrl] = useState(cfg.nasUrl);
  const [user, setUser] = useState(cfg.nasUser);
  const [pass, setPass] = useState(cfg.nasPassword);
  const save = () => set({ nasUrl: url.trim(), nasUser: user.trim(), nasPassword: pass });

  const run = async () => {
    save();
    setTest({ busy: true });
    try {
      const items = await listSlideshow({ ...cfg, source: 'nas', nasUrl: url.trim(), nasUser: user.trim(), nasPassword: pass }, { send: sendMessage, demo: status === 'demo' });
      setTest({ busy: false, ok: items.length > 0, msg: items.length ? `Connected — found ${items.length}${items.length >= 2000 ? '+' : ''} photos.` : 'Connected, but no photos were found in that folder.' });
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setTest({
        busy: false,
        ok: false,
        msg: /fetch|network|load failed/i.test(m)
          ? WEB
            ? 'Couldn’t reach the NAS. In a browser the NAS must allow cross-origin requests (CORS) — the Android app doesn’t need this.'
            : 'Couldn’t reach the NAS. Check the address and that this device is on your home network.'
          : m,
      });
    }
  };

  return (
    <View style={{ gap: 10, marginBottom: 6 }}>
      <T v="caption">
        Point at a photo folder shared over WebDAV (Synology, QNAP, TrueNAS, Unraid, Nextcloud) or any web folder listing, e.g.
        http://nas.local:5005/photo/Family. Turn on WebDAV in your NAS settings first.
      </T>
      <TextInput
        value={url}
        onChangeText={setUrl}
        onBlur={save}
        placeholder="http://nas.local:5005/photo/Family"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        accessibilityLabel="NAS folder address"
        style={input}
      />
      <View style={{ flexDirection: isPhone ? 'column' : 'row', gap: 10 }}>
        <TextInput
          value={user}
          onChangeText={setUser}
          onBlur={save}
          placeholder="Username (optional)"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          accessibilityLabel="NAS username"
          style={[input, { flex: 1 }]}
        />
        <TextInput
          value={pass}
          onChangeText={setPass}
          onBlur={save}
          placeholder="Password (optional)"
          secureTextEntry
          autoCapitalize="none"
          autoComplete="password"
          accessibilityLabel="NAS password"
          style={[input, { flex: 1 }]}
        />
      </View>
      <T v="caption">Tip: make a read-only NAS account just for the slideshow.</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <Button label="Test connection" icon="server" onPress={run} loading={test.busy} disabled={!url.trim()} />
        {test.msg && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }} accessibilityLiveRegion="polite">
            <Icon name={test.ok ? 'check' : 'x'} size={16} color={test.ok ? colors.green : colors.red} />
            <T v="caption" style={{ flexShrink: 1 }}>{test.msg}</T>
          </View>
        )}
      </View>
      <Row title="Include subfolders" hint="Up to 3 levels deep" right={<Toggle value={cfg.includeSubfolders} onChange={(v) => set({ includeSubfolders: v })} />} first />
    </View>
  );
}

