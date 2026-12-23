import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { CodeBlock } from '@/components/CodeBlock';
import { Button, Chip, LoadingBlock, Segmented, T, Toggle } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { Card, Row } from '@/components/SettingsKit';
import { useHass } from '@/ha/HomeAssistantProvider';
import { KEEP_FOLDER, splitMediaId } from '@/recordings/folder';
import { DEFAULT_RECORDINGS, RECORDINGS_COMMAND, type RecordingsPrefs } from '@/recordings/prefs';
import type { BrowseNode } from '@/recordings/reolink';
import { useSettings } from '@/state/settings';
import { DETECTION_KINDS, DETECTION_LABEL, type DetectionKind } from '@/security/detections';
import { BEFORE_SECONDS, CLIP_LENGTHS, type SaveToFolderPrefs } from '@/recordings/toFolder';
import { useRecordToFolder } from '@/recordings/useRecordToFolder';
import { useInputStyle } from '@/sheets/EntityPicker';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

/** The script Home Assistant runs to keep / unkeep / delete a recording and clean up old ones. */
export function recordingsScript(root: string): string {
  return `#!/bin/sh
# Haus Marks recordings: keep, unkeep or delete one recording, and clean up old ones.
# Recordings in a "${KEEP_FOLDER}" folder are never cleaned up.
ROOT="${root}"
KEEP="${KEEP_FOLDER}"
act="$1"; arg="$2"

if [ "$act" = cleanup ]; then
  find "$ROOT" -type f -mtime +"\${arg:-7}" ! -path "*/$KEEP/*" -delete
  find "$ROOT" -mindepth 1 -type d -empty ! -name "$KEEP" -delete
  exit 0
fi

f=$(realpath "$arg") || exit 1
case "$f" in "$ROOT"/*) ;; *) echo "not a recording: $f" >&2; exit 1 ;; esac
[ -f "$f" ] || exit 1
d=$(dirname "$f")
case "$act" in
  keep) mkdir -p "$d/$KEEP" && mv -n "$f" "$d/$KEEP/" ;;
  unkeep) [ "$(basename "$d")" = "$KEEP" ] && mv -n "$f" "$(dirname "$d")/" ;;
  delete) rm -f "$f" ;;
  *) exit 1 ;;
esac
`;
}

export const recordingsYaml = (days: number) => `shell_command:
  ${RECORDINGS_COMMAND}: sh /config/glass_house_recordings.sh {{ action }} "{{ file }}"
  delete_old_reolink_recordings: sh /config/glass_house_recordings.sh cleanup ${days}`;

/** Settings → Recordings: where recordings are, and the script that saves / deletes them. */
export function RecordingsSection() {
  const { settings, update } = useSettings();
  const { status, sendMessage } = useHass();
  const cfg: RecordingsPrefs = { ...DEFAULT_RECORDINGS, ...settings.recordings };
  const set = (patch: Partial<RecordingsPrefs>) => update({ recordings: { ...cfg, ...patch } });
  const [hasCommand, setHasCommand] = useState<boolean | null>(null);
  const [days, setDays] = useState('7');
  const input = useInputStyle();

  useEffect(() => {
    if (status !== 'connected') return;
    let cancelled = false;
    sendMessage<Record<string, Record<string, unknown>>>({ type: 'get_services' })
      .then((s) => !cancelled && setHasCommand(!!s.shell_command?.[RECORDINGS_COMMAND]))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [status, sendMessage]);

  const folderPath = cfg.folder ? splitMediaId(cfg.folder)?.path : null;
  const root = folderPath !== null && folderPath !== undefined ? `${cfg.mediaRoot.replace(/\/+$/, '')}${folderPath ? `/${folderPath}` : ''}` : null;
  const keepDays = Math.max(1, Math.min(365, Number(days) || 7));

  return (
    <>
      <Card title="Recordings">
        <T v="caption" style={{ fontSize: 13.5, marginBottom: 6 }}>
          Open a camera to watch its recordings under the live view. Haus Marks finds them in your recordings folder (a NAS share added to Home Assistant), and also on the cameras&apos; own SD cards through the Reolink integration.
        </T>
        <FolderPicker value={cfg.folder} title={cfg.folderTitle} onChoose={(id, title) => set({ folder: id, folderTitle: title })} onClear={() => set({ folder: null, folderTitle: undefined })} />
        <Row
          stack
          title="Camera recordings quality"
          hint="For recordings on the cameras' SD cards: Fast starts sooner, HD has more detail."
          right={
            <Segmented
              value={cfg.quality}
              options={[
                { value: 'sub', label: 'Fast' },
                { value: 'main', label: 'HD' },
              ]}
              onChange={(v) => set({ quality: v as RecordingsPrefs['quality'] })}
            />
          }
        />
      </Card>

      {cfg.folder && <SaveNewRecordings cfg={cfg} set={set} />}

      {cfg.folder && (
        <Card title="Save and delete recordings">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Icon name={hasCommand ? 'check' : 'settings'} size={18} color={hasCommand ? colors.green : undefined} />
            <T v="body" style={{ flex: 1 }}>
              {hasCommand === null ? 'Checking Home Assistant…' : hasCommand ? 'Set up: the star saves a recording, the trash deletes it.' : 'Deleting works now. Saving needs a small script in Home Assistant.'}
            </T>
          </View>
          <T v="caption" style={{ fontSize: 13.5, lineHeight: 19 }}>
            Saving moves a recording into a “{KEEP_FOLDER}” folder next to it, which the nightly clean-up skips. One script does saving, deleting and the clean-up:
          </T>
          <Row
            stack
            title="Where Home Assistant sees the media folder"
            hint="Home Assistant OS keeps it at /media (network storage added as Media is inside it)."
            right={<TextInput style={input} value={cfg.mediaRoot} onChangeText={(v) => set({ mediaRoot: v.trim() || '/media' })} accessibilityLabel="Media folder path" autoCapitalize="none" autoCorrect={false} />}
          />
          <Row stack title="Delete recordings older than (days)" right={<TextInput style={input} value={days} onChangeText={setDays} keyboardType="number-pad" accessibilityLabel="Days to keep recordings" />} />
          <T v="label" style={{ marginTop: 12 }}>1. Save this as /config/glass_house_recordings.sh</T>
          <T v="caption" style={{ marginBottom: 6 }}>With the File editor or Studio Code Server add-on, or the config share.</T>
          <CodeBlock text={recordingsScript(root ?? '/media')} label="script" />
          <T v="label" style={{ marginTop: 14 }}>2. Add this to configuration.yaml</T>
          <T v="caption" style={{ marginBottom: 6 }}>
            It replaces your current delete_old_reolink_recordings command, so your 3 AM automation keeps working and now skips saved recordings. Then restart Home Assistant (or reload Shell commands).
          </T>
          <CodeBlock text={recordingsYaml(keepDays)} label="configuration" />
        </Card>
      )}
    </>
  );
}

function FolderPicker({ value, title, onChoose, onClear }: { value: string | null; title?: string; onChoose: (id: string, title: string) => void; onClear: () => void }) {
  const p = usePalette();
  const { sendMessage, status } = useHass();
  const [trail, setTrail] = useState<{ id: string; title: string }[]>([{ id: 'media-source://media_source', title: 'Media' }]);
  const [node, setNode] = useState<BrowseNode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const here = trail[trail.length - 1];
  const live = status === 'connected';

  useEffect(() => {
    if (!live) return;
    let alive = true;
    sendMessage<BrowseNode>({ type: 'media_source/browse_media', media_content_id: here.id })
      .then((n) => alive && (setNode(n), setError(null)))
      .catch((e: unknown) => alive && (setNode(null), setError(e instanceof Error ? e.message : 'Couldn’t open this folder.')));
    return () => {
      alive = false;
    };
  }, [here.id, sendMessage, live]);

  const folders = (node?.children ?? []).filter((c) => c.can_expand);
  const chosen = value === here.id;
  const canChoose = here.id.startsWith('media-source://media_source/');

  return (
    <View style={{ gap: 10, marginBottom: 6 }}>
      {value ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="check" size={18} color={colors.green} />
          <T v="body" style={{ flex: 1 }} numberOfLines={2}>Recordings folder: {title || value}</T>
          <Button label="Remove" onPress={onClear} />
        </View>
      ) : (
        <T v="caption">Choose the folder your cameras record to. If your NAS isn&apos;t listed, add it in Home Assistant: Settings → System → Storage → Add network storage, as “Media”.</T>
      )}
      {!live ? (
        <T v="caption">Connect to Home Assistant to choose a folder.</T>
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 }} accessibilityRole="toolbar" accessibilityLabel="Folder path">
            {trail.map((t, i) => (
              <View key={t.id + i} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {i > 0 && <Icon name="chevronRight" size={14} color={p.textFaint} />}
                <Pressable
                  onPress={() => setTrail(trail.slice(0, i + 1))}
                  disabled={i === trail.length - 1}
                  accessibilityRole="button"
                  accessibilityLabel={`Go to ${t.title}`}
                  style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }}>
                  <T v="label" style={{ color: i === trail.length - 1 ? p.text : colors.blue }}>{t.title}</T>
                </Pressable>
              </View>
            ))}
          </View>
          <View style={{ borderRadius: 16, backgroundColor: p.surfaceSoft, overflow: 'hidden' }}>
            {!node && !error && <LoadingBlock label="Opening folder" style={{ minHeight: 100 }} />}
            {error && <T v="caption" style={{ padding: 14 }}>{error}</T>}
            {node && folders.length === 0 && <T v="caption" style={{ padding: 14 }}>No folders inside.</T>}
            {folders.map((f, i) => (
              <Pressable
                key={f.media_content_id}
                onPress={() => setTrail([...trail, { id: f.media_content_id, title: f.title }])}
                accessibilityRole="button"
                accessibilityLabel={`Open ${f.title}`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 14, borderTopWidth: i ? 1 : 0, borderTopColor: p.border, backgroundColor: pressed ? p.surfaceStrong : 'transparent' })}>
                <Icon name="grid" size={18} color={p.textDim} />
                <T v="body" style={{ flex: 1 }} numberOfLines={1}>{f.title}</T>
                <Icon name="chevronRight" size={16} color={p.textFaint} />
              </Pressable>
            ))}
          </View>
          {canChoose && (
            <Button
              label={chosen ? 'Using this folder' : 'Use this folder for recordings'}
              icon={chosen ? 'check' : 'film'}
              kind={chosen ? 'glass' : 'primary'}
              disabled={chosen}
              onPress={() => onChoose(here.id, trail.slice(1).map((t) => t.title).join(' / '))}
            />
          )}
        </>
      )}
    </View>
  );
}

/** Settings → Recordings: record new clips into the folder through Home Assistant. */
function SaveNewRecordings({ cfg, set }: { cfg: RecordingsPrefs; set: (patch: Partial<RecordingsPrefs>) => void }) {
  const { update } = useSettings();
  const { live, ready, save, base, cams, automations, sig, synced, keepOpen, batteryCams, streams } = useRecordToFolder();
  const change = (patch: Partial<SaveToFolderPrefs>) => set({ save: { ...cfg.save, ...patch } });
  const available = DETECTION_KINDS.filter((k) => cams.some((c) => c.sensors[k]));
  const toggleKind = (k: DetectionKind) => change({ kinds: save.kinds.includes(k) ? save.kinds.filter((x) => x !== k) : [...save.kinds, k] });
  const saving = !!synced && synced.sig !== sig && !synced.error;
  const recording = automations.length;

  let tone: 'good' | 'bad' | 'info' = 'info';
  let text: string;
  if (!save.enabled) text = 'Off: new recordings stay on the cameras only.';
  else if (!live) text = 'Connect to Home Assistant to save recordings here.';
  else if (!ready) text = 'Checking your cameras…';
  else if (!base) {
    tone = 'bad';
    text = 'Home Assistant can only save into its own media folder. Choose a folder under “My media” (network storage added as Media is there).';
  } else if (!cams.length) {
    tone = 'bad';
    text = 'No cameras with motion or person detection found. Saving needs the Reolink integration’s detection sensors.';
  } else if (synced?.error) {
    tone = 'bad';
    text = `Couldn’t save this to Home Assistant: ${synced.error}. Saving automations needs an admin account.`;
  } else if (saving || !synced) text = 'Saving to Home Assistant…';
  else {
    tone = 'good';
    text = `${recording} of ${cams.length} camera${cams.length === 1 ? '' : 's'} save new recordings to ${base}. Clips appear here a minute or so after they start.`;
  }

  return (
    <Card title="Save new recordings">
      <Row
        first
        title="Save new recordings to this folder"
        hint="When a camera spots something, Home Assistant records it into the folder, one sub-folder per camera and day. It runs in Home Assistant, so it works with Haus Marks closed."
        right={<Toggle value={save.enabled} onChange={(v) => change({ enabled: v })} loading={save.enabled && saving} />}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 8 }} accessibilityLiveRegion="polite">
        <Icon name={tone === 'good' ? 'check' : tone === 'bad' ? 'x' : 'film'} size={18} color={tone === 'good' ? colors.green : tone === 'bad' ? colors.red : undefined} />
        <T v="body" style={{ flex: 1 }}>{text}</T>
        {tone === 'bad' && synced?.error && <Button label="Try again" icon="refresh" onPress={() => update({ recordToFolderSynced: { ...synced, sig: 'retry' } })} />}
      </View>
      {save.enabled && (
        <>
          {available.length > 0 && (
            <Row
              stack
              title="Start recording on"
              hint="Cameras without any of these use motion."
              right={
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {available.map((k, i) => (
                    <Chip key={k} index={i} label={DETECTION_LABEL[k]} active={save.kinds.includes(k)} onPress={() => toggleKind(k)} />
                  ))}
                </View>
              }
            />
          )}
          <Row
            stack
            title="Clip length"
            hint="Recording carries on in more clips while the camera still sees something."
            right={<Segmented value={String(save.length)} options={CLIP_LENGTHS.map((n) => ({ value: String(n), label: n < 60 ? `${n} s` : `${n / 60} min` }))} onChange={(v) => change({ length: Number(v) })} />}
          />
          <Row
            title={`Start ${BEFORE_SECONDS} seconds before`}
            hint={
              `Clips begin at least ${BEFORE_SECONDS} seconds before the camera spotted something. Home Assistant keeps each camera’s video open all the time to do this, which uses more of your home network.` +
              (batteryCams.length ? ` Not for battery cameras (${batteryCams.join(', ')}): it would drain them.` : '')
            }
            right={<Toggle value={save.before} onChange={(v) => change({ before: v })} loading={live && save.before && keepOpen.length > 0 && !streams} />}
          />
          {save.before && !!streams?.error && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }} accessibilityLiveRegion="polite">
              <Icon name="x" size={18} color={colors.red} />
              <T v="body" style={{ flex: 1 }}>{`Couldn’t keep every camera’s video open: ${streams.error}. This needs an admin account. Clips may start late.`}</T>
            </View>
          )}
          <Row
            title="Only while recording is on"
            hint="Follows each camera’s Record switch, which the Security tab turns on and off with the security mode. Off saves every detection."
            right={<Toggle value={save.followRecordSwitch} onChange={(v) => change({ followRecordSwitch: v })} />}
          />
        </>
      )}
    </Card>
  );
}
