import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Pressable, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Checkbox, Chip, IconButton, Segmented, Spinner, T } from '@/components/controls';
import { useConfirm } from '@/components/Confirm';
import { Icon, type IconName } from '@/components/Icon';
import { CameraControls } from '@/camera/CameraControls';
import { RemoteVideo } from '@/camera/RemoteVideo';
import { useCameraFeatures } from '@/camera/useCameraFeatures';
import { useTalk } from '@/camera/useTalk';
import { ZoomableView } from '@/components/ZoomableView';
import { useOrderedCameras } from '@/ha/cameras';
import { nameOf } from '@/ha/format';
import { useAllEntities, useEntity, useHass } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { DEFAULT_RECORDINGS } from '@/recordings/prefs';
import { clipLength, clipTime, dayLabel } from '@/recordings/reolink';
import { useRecordings, type Clip } from '@/recordings/useRecordings';
import { setCameraOpen } from '@/sheets/context';
import { useSettings } from '@/state/settings';
import { colors } from '@/theme';
import { CameraFeed, LiveBadge } from '@/widgets/CameraFeed';

export const CAMERA_ASPECT_RATIO = 16 / 9;
const PANEL_WIDTH = 380;
const BG = '#0d0d12';

const TRIGGER_ICON: Record<string, IconName> = {
  Person: 'person',
  People: 'person',
  Face: 'person',
  Vehicle: 'car',
  Animal: 'paw',
  Pet: 'paw',
  Package: 'box',
  Visitor: 'bell',
  Doorbell: 'bell',
  Motion: 'motion',
};

/** "Person · Vehicle" → camera name with Reolink's Fluent / Clear / Snapshots suffix dropped */
const cameraName = (name: string) => name.replace(/\s+(fluent|clear|snapshots?(\s+(fluent|clear))?)$/i, '');

const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A recording, playing where the live view was (with the usual video controls). */
function RecordingPlayer({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => {
    p.muted = false;
    p.loop = false;
    p.play();
  });
  // start as soon as it can (some players ignore play() before the video is ready)
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay' && !player.playing) player.play();
    });
    return () => sub.remove();
  }, [player]);
  return <VideoView player={player} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} contentFit="contain" nativeControls />;
}

/**
 * The camera view: live video, or a recording playing in its place ("Back to live" returns).
 * Phones: full screen, recordings below (the expand button turns just the video sideways).
 * Tablets and computers: a large popup, recordings to the right in landscape, below in portrait.
 */
export function CameraSheet({ entityId, reason, onClose }: { entityId: string; reason?: string; onClose: () => void }) {
  const [current, setCurrent] = useState(entityId);
  const [live, setLive] = useState(false);
  const [clip, setClip] = useState<Clip | null>(null);
  const [clipUrl, setClipUrl] = useState<{ id: string; url: string | null; error?: string } | null>(null);
  const [immersive, setImmersive] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const { status, callService } = useHass();
  const [sound, setSound] = useState(false);
  const { isPhone } = useLayoutMetrics();
  const e = useEntity(current);
  const all = useAllEntities();
  const cameras = useOrderedCameras();
  const insets = useSafeAreaInsets();
  const name = cameraName(nameOf(e, current));
  // recordings: this camera's, or every camera's in one list
  const [everyCamera, setEveryCamera] = useState(false);
  const cameraNames = cameras.map((id) => cameraName(nameOf(all[id], id)));
  const rec = useRecordings(name, cameraNames, everyCamera);

  // spotlight, listening and talking
  const cam = useCameraFeatures(current);
  const talk = useTalk(cam.stream ?? current);
  const confirmAsk = useConfirm();
  const [setupNote, setSetupNote] = useState<string | null>(null);
  const [enabling, setEnabling] = useState<string | null>(null);
  const toggleOf = (id: string | null) => {
    const ent = id ? all[id] : undefined;
    return id ? { on: ent?.state === 'on', unavailable: !ent || ent.state === 'unavailable', ent } : null;
  };
  const spot = toggleOf(cam.spotlight);
  const siren = toggleOf(cam.siren);
  const connected = status === 'connected';
  const notice =
    setupNote ??
    (connected && cam.known && cam.snapshotOnly
      ? `Home Assistant only gets snapshots from this camera${cam.battery ? ' (battery cameras stream to Home Assistant through a Reolink Home Hub or NVR)' : ''}, so there's no sound to listen to or talk through here.`
      : enabling
        ? 'Home Assistant is turning on the stream and reloads the camera in about 30 seconds.'
        : null);

  // a phone turns sideways only while the video fills the screen
  useEffect(() => {
    setCameraOpen(isPhone && immersive);
    return () => setCameraOpen(false);
  }, [isPhone, immersive]);

  // switching camera goes back to live
  const [prevCam, setPrevCam] = useState(current);
  if (prevCam !== current) {
    setPrevCam(current);
    setClip(null);
    setSound(false);
    setSetupNote(null);
  }

  // look up the selected recording's video URL
  useEffect(() => {
    if (!clip) return;
    let cancelled = false;
    rec
      .resolve(clip)
      .then((url) => !cancelled && setClipUrl({ id: clip.id, url }))
      .catch((err) => !cancelled && setClipUrl({ id: clip.id, url: null, error: err instanceof Error ? err.message : String(err) }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip?.id]);
  const resolved = clip && clipUrl?.id === clip.id ? clipUrl : null;

  const onLayout = (ev: LayoutChangeEvent) => setBox({ w: ev.nativeEvent.layout.width, h: ev.nativeEvent.layout.height });
  const side = !isPhone && box.w > box.h * 1.15; // landscape popup: recordings on the right
  const showPanel = !(isPhone && immersive);
  const compactTop = isPhone && immersive && cameras.length > 1;

  const statusLine = clip ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
      <Icon name="film" size={15} color="#fff" />
      <T v="caption" media numberOfLines={1}>{`Recording · ${compactTop && clip.camera ? `${clip.camera} · ` : ''}${dayLabel(clip.date, todayYmd())} ${clipTime(clip.start)}`}</T>
    </View>
  ) : e?.state === 'unavailable' ? (
    <T v="caption" media>
      Unavailable
    </T>
  ) : (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
      {live ? (
        <LiveBadge inline />
      ) : (
        <T v="caption" media>
          {status === 'connected' ? 'Starting live view…' : status === 'demo' ? 'Demo camera' : 'Not connected'}
        </T>
      )}
      {reason ? (
        <T v="caption" media numberOfLines={1}>
          {reason}
        </T>
      ) : null}
    </View>
  );

  // the camera picker sits above the video
  const camChips =
    cameras.length > 1 ? (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={
          compactTop ? { gap: 8 } : { gap: 8, paddingLeft: (isPhone ? insets.left : 0) + 16, paddingRight: (isPhone ? insets.right : 0) + 16, paddingTop: 2, paddingBottom: 12 }
        }>
        {cameras.map((id, i) => (
          <Chip key={id} index={i} icon="cam" label={cameraName(nameOf(all[id], id))} active={id === current} onPress={() => setCurrent(id)} />
        ))}
      </ScrollView>
    ) : null;

  const header = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingTop: isPhone ? insets.top + (compactTop ? 8 : 10) : 18,
        paddingBottom: compactTop ? 8 : 12,
        paddingLeft: (isPhone ? insets.left : 0) + 20,
        paddingRight: (isPhone ? insets.right : 0) + 14,
      }}>
      {compactTop ? (
        // full screen on a sideways phone: the camera picker takes the title's place
        <View style={{ flex: 1, gap: 6 }}>
          {camChips}
          {statusLine}
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <T v="title" media numberOfLines={1}>
            {/* a recording from the all-cameras list can be another camera's */}
            {clip ? (clip.camera ?? 'Unknown camera') : name}
          </T>
          {statusLine}
        </View>
      )}
      {clip ? <Button label="Back to live" icon="cctv" kind="primary" onPress={() => setClip(null)} /> : null}
      {isPhone ? <IconButton icon="expand" size={44} onPress={() => setImmersive((v) => !v)} accessibilityLabel={immersive ? 'Show recordings' : 'Full-screen video'} /> : null}
      <IconButton icon="x" size={44} onPress={onClose} accessibilityLabel="Close camera" />
    </View>
  );

  const video = (
    <View style={{ flex: 1, backgroundColor: '#000', overflow: 'hidden' }}>
      {/* pinch to zoom; a new camera or recording starts unzoomed */}
      <ZoomableView key={`${current}|${clip?.id ?? 'live'}`}>
        {clip ? (
          status === 'demo' ? (
            <>
              <CameraFeed entity={e} />
              <View style={{ position: 'absolute', left: 0, right: 0, bottom: 18, alignItems: 'center' }}>
                <T v="caption" media>
                  Recordings play here when connected to Home Assistant
                </T>
              </View>
            </>
          ) : resolved?.url ? (
            <RecordingPlayer key={resolved.url} url={resolved.url} />
          ) : resolved?.error ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
              <T v="caption" media style={{ textAlign: 'center' }}>{`Couldn't play this recording: ${resolved.error}`}</T>
            </View>
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <Spinner color="#fff" />
              <T v="caption" media>
                Loading recording…
              </T>
            </View>
          )
        ) : (
          <>
            {talk.remote ? (
              <RemoteVideo stream={talk.remote} />
            ) : (
              <CameraFeed entity={e} live refreshMs={1500} contentFit="contain" onLiveChange={setLive} audio={sound && !talk.active} />
            )}
          </>
        )}
      </ZoomableView>
    </View>
  );

  const controls = !clip ? (
    <CameraControls
      spotlight={spot && cam.spotlight ? { ...spot, toggle: () => void callService(cam.spotlight!.split('.')[0], 'toggle', { entity_id: cam.spotlight }).catch(() => {}) } : null}
      siren={
        siren && cam.siren
          ? {
              ...siren,
              toggle: async () => {
                const id = cam.siren!;
                if (siren.on) return void callService('siren', 'turn_off', { entity_id: id }).catch(() => {});
                const ok = await confirmAsk({ title: 'Sound the siren?', message: `${name}'s siren goes off until you stop it.`, confirmLabel: 'Sound siren', destructive: true, icon: 'siren' });
                if (ok) callService('siren', 'turn_on', { entity_id: id }).catch(() => {});
              },
            }
          : null
      }
      sound={connected && cam.listen ? { on: sound, toggle: () => setSound((v) => !v) } : null}
      talk={{ ...talk, available: connected && (cam.talk === 'ready' || cam.talk === 'try') }}
      talkSetup={
        connected && cam.talk === 'setup'
          ? () =>
              setSetupNote((n) =>
                n ? null : "This camera has a speaker, but Home Assistant isn't offering talk for it yet: turn on “Two-way audio” in Settings → System → Labs and set the Reolink integration's Protocol option to RTSP.",
              )
          : null
      }
      notice={notice}
      compact={isPhone && immersive}
      stream={
        connected && cam.disabledStream
          ? {
              busy: enabling === cam.disabledStream.entity_id,
              enable: () => {
                const id = cam.disabledStream!.entity_id;
                setEnabling(id);
                cam.enableStream(id).catch(() => setEnabling(null));
              },
            }
          : null
      }
    />
  ) : null;

  const panel = (
    <RecordingsPanel
      rec={rec}
      everyCamera={everyCamera}
      onEveryCamera={cameras.length > 1 ? setEveryCamera : undefined}
      selected={clip}
      onSelect={(c) => {
        talk.stop();
        setClip(c);
      }}
    />
  );

  // camera picker above the video, its controls below, on every layout (full screen too)
  if (isPhone) {
    return (
      <View style={{ flex: 1, backgroundColor: BG }} onLayout={onLayout}>
        {header}
        {!compactTop && camChips}
        {immersive ? (
          <>
            <View style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}>{video}</View>
            <View style={{ paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: insets.bottom }}>{controls}</View>
          </>
        ) : (
          <>
            <View style={{ width: '100%', aspectRatio: CAMERA_ASPECT_RATIO }}>{video}</View>
            {controls}
          </>
        )}
        {showPanel && <View style={{ flex: 1, paddingBottom: insets.bottom }}>{panel}</View>}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: BG }} onLayout={onLayout}>
      {header}
      <View style={{ flex: 1, flexDirection: side ? 'row' : 'column' }}>
        <View style={side ? { flex: 1, marginBottom: 18 } : undefined}>
          {camChips}
          <View
            style={
              side ? { flex: 1, marginLeft: 18, borderRadius: 18, overflow: 'hidden' } : { width: '100%', aspectRatio: CAMERA_ASPECT_RATIO, maxHeight: box.h ? box.h * 0.55 : undefined }
            }>
            {video}
          </View>
          {controls}
        </View>
        <View style={side ? { width: PANEL_WIDTH } : { flex: 1 }}>{panel}</View>
      </View>
    </View>
  );
}

/* ---------- recordings list ---------- */

function RecordingsPanel({
  rec,
  everyCamera,
  onEveryCamera,
  selected,
  onSelect,
}: {
  rec: ReturnType<typeof useRecordings>;
  everyCamera: boolean;
  /** missing with only one camera */
  onEveryCamera?: (v: boolean) => void;
  selected: Clip | null;
  onSelect: (c: Clip | null) => void;
}) {
  const confirm = useConfirm();
  const { settings, update } = useSettings();
  const [savedOnly, setSavedOnly] = useState(false);
  const today = todayYmd();
  const { state } = rec;

  const quality = { ...DEFAULT_RECORDINGS, ...settings.recordings }.quality;
  const titleRow = (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 4, gap: 8 }}>
      <T v="title" media style={{ flex: 1, fontSize: 18 }}>
        Recordings
      </T>
      {rec.onCameras ? (
        <Segmented
          value={quality}
          options={[
            { value: 'sub', label: 'Fast' },
            { value: 'main', label: 'HD' },
          ]}
          onChange={(v) => update({ recordings: { ...DEFAULT_RECORDINGS, ...settings.recordings, quality: v as 'sub' | 'main' } })}
        />
      ) : null}
      <IconButton icon="refresh" size={40} onPress={rec.refresh} accessibilityLabel="Refresh recordings" />
    </View>
  );
  const head = (
    <>
      {titleRow}
      {onEveryCamera || rec.canKeep ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 9, paddingRight: 18, paddingVertical: 4, gap: 8 }}>
          {onEveryCamera ? <Checkbox label="All cameras" showLabel media value={everyCamera} onChange={onEveryCamera} /> : null}
          {rec.canKeep ? <Chip index={0} icon="star" label="Saved" active={savedOnly} onPress={() => setSavedOnly((v) => !v)} /> : null}
        </View>
      ) : null}
    </>
  );

  if (state.phase === 'loading')
    return (
      <View style={{ flex: 1 }}>
        {head}
        <View style={{ padding: 28, alignItems: 'center', gap: 10 }}>
          <Spinner color="#fff" />
          <T v="caption" media>
            Finding recordings…
          </T>
        </View>
      </View>
    );
  if (state.phase !== 'ready')
    return (
      <View style={{ flex: 1 }}>
        {head}
        <View style={{ padding: 18, flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
          <Icon name="film" size={20} color="rgba(255,255,255,0.7)" />
          <T v="caption" media style={{ flex: 1, lineHeight: 19 }}>
            {state.phase === 'error' ? `Couldn't load recordings: ${state.message}` : state.reason}
          </T>
        </View>
      </View>
    );

  // the timeline: every day newest first; "Saved" keeps only saved clips (and their days)
  const onlySaved = savedOnly && rec.canKeep;
  const days = onlySaved ? rec.saved : rec.timeline;
  const hasMore = rec.hasMore && !onlySaved;
  const nearEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    if (hasMore && contentOffset.y + layoutMeasurement.height > contentSize.height - 240) rec.loadMore();
  };

  const askDelete = async (c: Clip) => {
    const ok = await confirm({
      title: 'Delete this recording?',
      message: `${everyCamera && c.camera ? `${c.camera}, ` : ''}${dayLabel(c.date, today)} at ${clipTime(c.start)}${c.kept ? ' — it was saved' : ''}. It's deleted from your recordings folder and can't be recovered.`,
      confirmLabel: 'Delete recording',
    });
    if (!ok) return;
    if (selected?.id === c.id) onSelect(null);
    await rec.remove(c).catch(() => {});
  };

  return (
    <View style={{ flex: 1 }}>
      {head}
      {rec.needsScript ? (
        <T v="caption" media style={{ paddingHorizontal: 18, paddingBottom: 6, lineHeight: 18 }}>
          To save recordings so the clean-up skips them, add the Haus Marks recordings script to Home Assistant (Settings → Recordings).
        </T>
      ) : null}
      {rec.failed.length ? (
        <T v="caption" media style={{ paddingHorizontal: 18, paddingBottom: 6, lineHeight: 18 }}>
          {`Couldn't load recordings from ${rec.failed.join(', ')}.`}
        </T>
      ) : null}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 18 }} onScroll={nearEnd} scrollEventThrottle={100}>
        {days.length === 0 ? (
          <T v="caption" media style={{ padding: 18 }}>
            {onlySaved ? 'No saved recordings. Tap the star on one to keep it from the clean-up.' : 'No recordings.'}
          </T>
        ) : (
          days.map((d) => (
            <View key={d.date}>
              <View accessibilityRole="header" style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingHorizontal: 8, paddingTop: 14, paddingBottom: 6 }}>
                <T v="label" media style={{ fontSize: 15 }}>
                  {dayLabel(d.date, today)}
                </T>
                {d.clips.length || !d.loading ? <T v="caption" media>{`${d.clips.length} clip${d.clips.length === 1 ? '' : 's'}`}</T> : null}
              </View>
              {d.failed.length ? (
                <T v="caption" media style={{ padding: 12 }}>
                  {everyCamera ? `Couldn't load this day's recordings from ${d.failed.join(', ')}.` : "Couldn't load this day's recordings."}
                </T>
              ) : null}
              {d.loading ? (
                <View style={{ padding: 16, alignItems: 'flex-start', paddingLeft: 20 }}>
                  <Spinner color="#fff" />
                </View>
              ) : null}
              {d.clips.length === 0 ? (
                d.loading || d.failed.length ? null : (
                  <T v="caption" media style={{ padding: 12 }}>
                    No recordings.
                  </T>
                )
              ) : (
                d.clips.map((c, i, arr) => (
                  <ClipRow
                    key={c.id}
                    clip={c}
                    today={today}
                    first={i === 0}
                    last={i === arr.length - 1}
                    active={selected?.id === c.id}
                    busy={rec.busy === c.id}
                    showCamera={everyCamera}
                    canKeep={rec.canKeep && rec.canEdit(c)}
                    canDelete={rec.canEdit(c)}
                    onPlay={() => onSelect(c)}
                    onKeep={(v) => rec.keep(c, v).catch(() => {})}
                    onDelete={() => askDelete(c)}
                  />
                ))
              )}
            </View>
          ))
        )}
        {hasMore ? (
          <View style={{ alignItems: 'center', paddingTop: 12 }}>
            <Button label="Show earlier days" icon="chevronDown" onPress={rec.loadMore} />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function ClipRow({
  clip,
  today,
  first,
  last,
  active,
  busy,
  showCamera,
  canKeep,
  canDelete,
  onPlay,
  onKeep,
  onDelete,
}: {
  clip: Clip;
  today: string;
  /** first / last of its day: the timeline line stops at the dot */
  first: boolean;
  last: boolean;
  active: boolean;
  busy: boolean;
  /** name the camera (the list has every camera's) */
  showCamera: boolean;
  canKeep: boolean;
  canDelete: boolean;
  onPlay: () => void;
  onKeep: (v: boolean) => void;
  onDelete: () => void;
}) {
  const icon = TRIGGER_ICON[clip.triggers[0] ?? ''] ?? 'film';
  const camera = showCamera ? (clip.camera ?? 'Unknown camera') : null;
  const meta = [camera, clipLength(clip.duration), clip.triggers.join(' · ')].filter(Boolean).join('  ·  ');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 16, backgroundColor: active ? 'rgba(255,255,255,0.16)' : 'transparent', marginBottom: 2 }}>
      <Pressable
        onPress={onPlay}
        accessibilityRole="button"
        accessibilityLabel={`Play recording from ${camera ? `${camera}, ` : ''}${dayLabel(clip.date, today)} at ${clipTime(clip.start)}${clip.triggers.length ? `, ${clip.triggers.join(', ')}` : ''}${clip.kept ? ', saved' : ''}`}
        accessibilityState={{ selected: active }}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingLeft: 10, minHeight: 60 }}>
        {/* timeline: a line through the day's clips, one dot each */}
        <View style={{ width: 40, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ position: 'absolute', width: 2, top: first ? '50%' : -10, bottom: last ? '50%' : -10, backgroundColor: 'rgba(255,255,255,0.18)' }} />
          <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? colors.blueStrong : '#24242c' }}>
            <Icon name={active ? 'play' : icon} size={18} color="#fff" />
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <T v="body" media>
              {clipTime(clip.start)}
            </T>
            {clip.kept ? <Icon name="star" size={14} color={colors.warm} /> : null}
          </View>
          {meta ? (
            <T v="caption" media numberOfLines={1}>
              {meta}
            </T>
          ) : null}
        </View>
      </Pressable>
      {busy ? (
        <View style={{ width: 88, alignItems: 'center' }}>
          <Spinner color="#fff" />
        </View>
      ) : (
        <>
          {canKeep && (
            <IconButton
              icon="star"
              size={44}
              tint={clip.kept ? colors.warm : undefined}
              color={clip.kept ? colors.warmIcon : undefined}
              onPress={() => onKeep(!clip.kept)}
              accessibilityLabel={clip.kept ? 'Saved. Tap to unsave — the clean-up can delete it again' : 'Save — the clean-up never deletes it'}
            />
          )}
          {canDelete && <IconButton icon="trash" size={44} onPress={onDelete} accessibilityLabel="Delete recording" />}
        </>
      )}
    </View>
  );
}
