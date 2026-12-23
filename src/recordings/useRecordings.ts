import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useHass } from '@/ha/HomeAssistantProvider';
import { useSettings } from '@/state/settings';
import { DEFAULT_RECORDINGS, RECORDINGS_COMMAND, type RecordingsPrefs } from './prefs';
import { filePath, isVideoFile, keptPath, mediaIdFor, sortClips, splitMediaId, toFileClip, type FileClip } from './folder';
import { ownerOfClip, ownerOfTitle } from './owner';
import { absoluteUrl, cameraNodes, mergeClips, parseClips, parseDays, pickResolution, REOLINK_ROOT, triggerFolders, type BrowseNode } from './reolink';

export interface Clip {
  id: string;
  /** the camera it's from (null: a file that doesn't say) */
  camera: string | null;
  date: string;
  start: string;
  duration: number | null;
  triggers: string[];
  /** in the Saved folder: never cleaned up (files only) */
  kept?: boolean;
  file?: FileClip;
}

/** One camera's day on its own storage; its clips load when the timeline gets there. */
interface CameraDay {
  id: string;
  date: string;
  camera: string;
}

export interface TimelineDay {
  date: string;
  clips: Clip[];
  /** cameras whose clips for this day are still loading / didn't load */
  loading: boolean;
  failed: string[];
}

type State =
  | { phase: 'loading' }
  /** clips: files in the recordings folder. cameraDays: days on the cameras' own storage */
  | { phase: 'ready'; clips: Clip[]; cameraDays: CameraDay[]; failed: string[] }
  | { phase: 'none'; reason: string }
  | { phase: 'error'; message: string };

const MAX_FILES = 3000;

/** Every video file under some folders (breadth-first, a few requests at a time). */
async function walk(browse: (id: string) => Promise<BrowseNode>, folders: string[]): Promise<BrowseNode[]> {
  const files: BrowseNode[] = [];
  let queue = folders;
  for (let depth = 0; depth < 7 && queue.length && files.length < MAX_FILES; depth++) {
    const next: string[] = [];
    for (let i = 0; i < queue.length; i += 6) {
      const nodes = await Promise.all(queue.slice(i, i + 6).map((id) => browse(id).catch(() => null)));
      for (const n of nodes) {
        for (const c of n?.children ?? []) {
          if (c.can_expand && !isVideoFile(c)) next.push(c.media_content_id);
          else if (isVideoFile(c)) files.push(c);
        }
      }
    }
    queue = next;
  }
  return files;
}

const DEMO_CLIPS: [daysAgo: number, start: string, duration: number, triggers: string[], kept?: boolean][] = [
  [0, '14:32:08', 41, ['Person']],
  [0, '11:05:44', 18, ['Vehicle']],
  [0, '08:17:02', 65, ['Person', 'Package'], true],
  [1, '21:48:30', 22, ['Animal']],
  [1, '17:02:11', 34, ['Motion']],
];

/** The demo house's clips: a few per camera, each camera's at its own times. */
function demoClips(cameras: string[], all: string[]): Clip[] {
  const clips = cameras.flatMap((camera) => {
    const nth = Math.max(0, all.indexOf(camera));
    return DEMO_CLIPS.map(([daysAgo, start, duration, triggers, kept], i): Clip => {
      const d = new Date();
      d.setDate(d.getDate() - daysAgo);
      const [h, m, s] = start.split(':').map(Number);
      const min = h * 60 + m - nth * 17;
      const pad = (x: number) => String(x).padStart(2, '0');
      return { id: `demo:${camera}:${i}`, camera, date: ymd(d), start: `${pad(Math.floor(min / 60))}:${pad(min % 60)}:${pad(s)}`, duration, triggers, kept };
    });
  });
  return newestFirst(clips);
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const newestFirst = (clips: Clip[]) => [...clips].sort((a, b) => `${b.date}T${b.start.padStart(8, '0')}`.localeCompare(`${a.date}T${a.start.padStart(8, '0')}`));

/**
 * Recordings for one camera, or every camera's in one list (`everyCamera`). Files in the recordings folder (Settings) come first and can be
 * kept or deleted; cameras without any there use their own storage (Reolink SD card / NVR) through Home
 * Assistant, which can only be watched. `cameras` are all the cameras' names, to tell whose
 * recording is whose.
 */
export function useRecordings(cameraName: string, cameras: string[], everyCamera: boolean) {
  const { status, sendMessage, callService, haUrl } = useHass();
  const { settings } = useSettings();
  const prefs: RecordingsPrefs = { ...DEFAULT_RECORDINGS, ...settings.recordings };
  const demo = status === 'demo';
  const live = status === 'connected';
  const [state, setState] = useState<State>({ phase: 'loading' });
  // the timeline grows a few days at a time as it scrolls
  const [pages, setPages] = useState(1);
  /** clips on the cameras' own storage, by day id */
  const [dayClips, setDayClips] = useState<Record<string, Clip[] | 'error'>>({});
  const [reload, setReload] = useState(0);
  const [hasCommand, setHasCommand] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const browse = useCallback((id: string) => sendMessage<BrowseNode>({ type: 'media_source/browse_media', media_content_id: id }), [sendMessage]);

  // is the keep / delete script set up in Home Assistant?
  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    sendMessage<Record<string, Record<string, unknown>>>({ type: 'get_services' })
      .then((s) => !cancelled && setHasCommand(!!s.shell_command?.[RECORDINGS_COMMAND]))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [live, sendMessage]);

  const names = [...new Set([cameraName, ...cameras])];
  const key = `${everyCamera ? '*' : cameraName}|${[...names].sort().join('|')}|${prefs.folder}|${prefs.quality}|${status}|${reload}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  if (loadedKey !== key) {
    setLoadedKey(key);
    setState({ phase: 'loading' });
    setDayClips({});
    setPages(1);
  }

  useEffect(() => {
    let cancelled = false;
    const done = (s: State) => !cancelled && setState(s);
    (async () => {
      if (demo) return done({ phase: 'ready', clips: demoClips(everyCamera ? names : [cameraName], names), cameraDays: [], failed: [] });
      if (!live) return done({ phase: 'none', reason: 'Connect to Home Assistant to see recordings.' });
      const wanted = (owner: string | null) => everyCamera || owner === cameraName;

      // 1. the recordings folder (NAS share)
      let clips: Clip[] = [];
      let unnamed = 0;
      if (prefs.folder) {
        try {
          const top = (await browse(prefs.folder)).children ?? [];
          const folders = top.filter((c) => c.can_expand && !isVideoFile(c)).map((f) => ({ id: f.media_content_id, owner: ownerOfTitle(f.title, names) }));
          // the camera's own folder if it has one, or else any that aren't another camera's
          const own = folders.filter((f) => f.owner === cameraName);
          const toWalk = everyCamera ? folders : own.length ? own : folders.filter((f) => !f.owner);
          const files = [...top.filter(isVideoFile), ...(await walk(browse, toWalk.map((f) => f.id)))];
          const root = splitMediaId(prefs.folder)?.path ?? '';
          for (const f of sortClips(files.map(toFileClip).filter((c): c is FileClip => !!c))) {
            const camera = ownerOfClip(f, root, names);
            if (!camera) unnamed++;
            if (wanted(camera)) clips.push({ id: f.id, camera, date: f.date, start: f.start, duration: null, triggers: [], kept: f.kept, file: f });
          }
        } catch (e) {
          if (!prefs.folder.startsWith(REOLINK_ROOT)) return done({ phase: 'error', message: e instanceof Error ? e.message : String(e) });
          clips = [];
        }
      }

      // 2. the cameras' own storage, through the Reolink integration, for those with no files
      const cameraDays: CameraDay[] = [];
      const failed: string[] = [];
      const withFiles = new Set(clips.map((c) => c.camera));
      let onCamera = false;
      if (everyCamera || !clips.length) {
        const nodes = await browse(REOLINK_ROOT)
          .then((r) => cameraNodes(r.children ?? []))
          .catch(() => []); // no Reolink integration
        await Promise.all(
          nodes.map(async (node) => {
            const owner = names.length === 1 && nodes.length === 1 ? names[0] : ownerOfTitle(node.title, names);
            if (!wanted(owner) || (owner && withFiles.has(owner))) return;
            onCamera = true;
            const camera = owner ?? node.title;
            try {
              const res = pickResolution((await browse(node.media_content_id)).children ?? [], prefs.quality);
              if (res) cameraDays.push(...parseDays((await browse(res.media_content_id)).children ?? []).map((d) => ({ ...d, camera })));
            } catch {
              failed.push(camera);
            }
          }),
        );
      }
      if (clips.length || cameraDays.length) return done({ phase: 'ready', clips, cameraDays, failed });
      if (failed.length) return done({ phase: 'error', message: `${failed.join(', ')} didn't answer.` });
      if (onCamera) return done({ phase: 'none', reason: 'No recordings in the last 31 days.' });
      const who = everyCamera ? 'any camera' : cameraName;
      if (unnamed) return done({ phase: 'none', reason: `No recordings found for ${who}. ${unnamed} in ${prefs.folderTitle ?? 'the recordings folder'} ${unnamed === 1 ? "doesn't" : "don't"} say which camera ${unnamed === 1 ? "it's" : "they're"} from: turn on All cameras to see ${unnamed === 1 ? 'it' : 'them'}.` });
      done({
        phase: 'none',
        reason: prefs.folder
          ? `No recordings found for ${who} in ${prefs.folderTitle ?? 'the recordings folder'}.`
          : `No recordings found for ${who}. Add your recordings folder in Settings → Recordings, or record to the camera's SD card.`,
      });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // the days on show: camera storage is slow, so fewer of those at a time
  const allDates = useMemo(() => (state.phase === 'ready' ? [...new Set([...state.clips, ...state.cameraDays].map((c) => c.date))].sort().reverse() : []), [state]);
  const onCameras = state.phase === 'ready' && state.cameraDays.length > 0;
  const shown = pages * (onCameras ? 2 : 7);
  const dates = useMemo(() => allDates.slice(0, shown), [allDates, shown]);
  const hasMore = allDates.length > dates.length;
  const loadMore = useCallback(() => setPages((n) => n + 1), []);

  // camera storage: fetch each shown day's clips (once)
  const asked = useRef<{ key: string; ids: Set<string> }>({ key: '', ids: new Set() });
  useEffect(() => {
    if (state.phase !== 'ready' || loadedKey !== key) return;
    if (asked.current.key !== key) asked.current = { key, ids: new Set() };
    const { ids } = asked.current;
    const put = (id: string, clips: Clip[] | 'error') => {
      // (not if the list has changed since)
      if (asked.current.ids === ids) setDayClips((m) => ({ ...m, [id]: clips }));
    };
    for (const d of state.cameraDays) {
      if (!dates.includes(d.date) || ids.has(d.id)) continue;
      ids.add(d.id);
      (async () => {
        const nodes = (await browse(d.id)).children ?? [];
        // NVRs group a day's clips by trigger
        const extra = await Promise.all(triggerFolders(nodes).map(async (f) => parseClips((await browse(f.id)).children ?? [], f.trigger)));
        put(d.id, mergeClips([parseClips(nodes), ...extra]).map((c) => ({ ...c, date: d.date, camera: d.camera })));
      })().catch(() => put(d.id, 'error'));
    }
  }, [state, dates, browse, key, loadedKey]);

  /** the days on show, newest first, with their clips (camera storage: as far as loaded) */
  const timeline: TimelineDay[] = useMemo(() => {
    if (state.phase !== 'ready') return [];
    return dates.map((date) => {
      const onCamera = state.cameraDays.filter((d) => d.date === date);
      const loaded = onCamera.flatMap((d) => {
        const c = dayClips[d.id];
        return Array.isArray(c) ? c : [];
      });
      return {
        date,
        clips: newestFirst([...state.clips.filter((c) => c.date === date), ...loaded]),
        loading: onCamera.some((d) => !dayClips[d.id]),
        failed: onCamera.filter((d) => dayClips[d.id] === 'error').map((d) => d.camera),
      };
    });
  }, [state, dayClips, dates]);

  /** every saved clip by day, however far back (only files can be saved) */
  const saved: TimelineDay[] = useMemo(() => {
    const kept = state.phase === 'ready' ? state.clips.filter((c) => c.kept) : [];
    return [...new Set(kept.map((c) => c.date))].map((date) => ({ date, clips: kept.filter((c) => c.date === date), loading: false, failed: [] }));
  }, [state]);

  /** a playable URL for a clip (null in demo mode) */
  const resolve = useCallback(
    async (clip: Clip): Promise<string | null> => {
      if (demo) return null;
      const r = await sendMessage<{ url: string }>({ type: 'media_source/resolve_media', media_content_id: clip.id, expires: 3600 });
      return absoluteUrl(r.url, haUrl);
    },
    [demo, sendMessage, haUrl],
  );

  const patchClip = (id: string, patch: Partial<Clip> | null) =>
    setState((s) => {
      if (s.phase !== 'ready') return s;
      const clips = patch ? s.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)) : s.clips.filter((c) => c.id !== id);
      return { ...s, clips };
    });

  const hasFiles = state.phase === 'ready' && state.clips.some((c) => c.file);
  /** keeping needs the recordings script in Home Assistant; deleting works without it */
  const canKeep = demo || (hasFiles && hasCommand);

  const keep = async (clip: Clip, on: boolean) => {
    setBusy(clip.id);
    try {
      if (!demo && clip.file) {
        await callService('shell_command', RECORDINGS_COMMAND, { action: on ? 'keep' : 'unkeep', file: filePath(clip.file, prefs.mediaRoot) });
        // the file moved: its id changes with it
        const path = keptPath(clip.file.path, on);
        const id = mediaIdFor(splitMediaId(clip.id)?.dir ?? 'local', path);
        patchClip(clip.id, { kept: on, id, file: { ...clip.file, path, id, kept: on } });
      } else patchClip(clip.id, { kept: on });
    } finally {
      setBusy(null);
    }
  };

  const remove = async (clip: Clip) => {
    setBusy(clip.id);
    try {
      if (!demo) {
        try {
          await sendMessage({ type: 'media_source/local_source/remove', media_content_id: clip.id });
        } catch (e) {
          if (!hasCommand || !clip.file) throw e;
          await callService('shell_command', RECORDINGS_COMMAND, { action: 'delete', file: filePath(clip.file, prefs.mediaRoot) });
        }
      }
      patchClip(clip.id, null);
    } finally {
      setBusy(null);
    }
  };

  return {
    state,
    timeline,
    saved,
    hasMore,
    loadMore,
    resolve,
    keep,
    remove,
    canKeep,
    /** clips on a camera's own storage can only be watched */
    canEdit: (clip: Clip) => demo || !!clip.file,
    needsScript: hasFiles && !hasCommand && !demo,
    busy,
    /** some of these come from the cameras' own storage (Fast / HD applies) */
    onCameras,
    failed: state.phase === 'ready' ? state.failed : [],
    refresh: () => setReload((n) => n + 1),
  };
}
