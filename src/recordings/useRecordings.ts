import { useCallback, useEffect, useMemo, useState } from 'react';

import { useHass } from '@/ha/HomeAssistantProvider';
import { useSettings } from '@/state/settings';
import { DEFAULT_RECORDINGS, RECORDINGS_COMMAND, type RecordingsPrefs } from './prefs';
import { cameraFolder, filePath, forCamera, isVideoFile, keptPath, mediaIdFor, sortClips, splitMediaId, toFileClip, type FileClip } from './folder';
import { absoluteUrl, matchCameraNode, mergeClips, parseClips, parseDays, pickResolution, REOLINK_ROOT, triggerFolders, type BrowseNode } from './reolink';

export interface Clip {
  id: string;
  date: string;
  start: string;
  duration: number | null;
  triggers: string[];
  /** in the Saved folder: never cleaned up (files only) */
  kept?: boolean;
  file?: FileClip;
}

type Source = 'folder' | 'camera';
type State =
  | { phase: 'loading' }
  | { phase: 'ready'; source: Source; clips: Clip[]; days: string[]; reolinkDays?: { id: string; date: string }[] }
  | { phase: 'none'; reason: string }
  | { phase: 'error'; message: string };

const MAX_FILES = 3000;

/** Every video file under a folder (breadth-first, a few requests at a time). */
async function walk(browse: (id: string) => Promise<BrowseNode>, root: string): Promise<BrowseNode[]> {
  const files: BrowseNode[] = [];
  let queue = [root];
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

const DEMO_CLIPS = (today: string, yesterday: string): Clip[] => [
  { id: 'demo:1', date: today, start: '14:32:08', duration: 41, triggers: ['Person'] },
  { id: 'demo:2', date: today, start: '11:05:44', duration: 18, triggers: ['Vehicle'] },
  { id: 'demo:3', date: today, start: '08:17:02', duration: 65, triggers: ['Person', 'Package'], kept: true },
  { id: 'demo:4', date: yesterday, start: '21:48:30', duration: 22, triggers: ['Animal'] },
  { id: 'demo:5', date: yesterday, start: '17:02:11', duration: 34, triggers: ['Motion'] },
];

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Recordings for one camera. Files in the recordings folder (Settings) come first and can be
 * kept or deleted; otherwise the camera's own storage (Reolink SD card / NVR) through Home
 * Assistant, which can only be watched.
 */
export function useRecordings(cameraName: string) {
  const { status, sendMessage, callService, haUrl } = useHass();
  const { settings } = useSettings();
  const prefs: RecordingsPrefs = { ...DEFAULT_RECORDINGS, ...settings.recordings };
  const demo = status === 'demo';
  const live = status === 'connected';
  const [state, setState] = useState<State>({ phase: 'loading' });
  // camera storage loads a few days at a time as the timeline scrolls
  const [shownDays, setShownDays] = useState(2);
  const [dayClips, setDayClips] = useState<Record<string, Clip[] | 'loading' | 'error'>>({});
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

  const key = `${cameraName}|${prefs.folder}|${prefs.quality}|${status}|${reload}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  if (loadedKey !== key) {
    setLoadedKey(key);
    setState({ phase: 'loading' });
    setDayClips({});
    setShownDays(2);
  }

  useEffect(() => {
    let cancelled = false;
    const done = (s: State) => !cancelled && setState(s);
    (async () => {
      if (demo) {
        const t = new Date();
        const y = new Date(t);
        y.setDate(t.getDate() - 1);
        const clips = DEMO_CLIPS(ymd(t), ymd(y));
        return done({ phase: 'ready', source: 'folder', clips, days: [...new Set(clips.map((c) => c.date))] });
      }
      if (!live) return done({ phase: 'none', reason: 'Connect to Home Assistant to see recordings.' });

      // 1. the recordings folder (NAS share)
      if (prefs.folder) {
        try {
          const top = await browse(prefs.folder);
          const sub = cameraFolder((top.children ?? []).filter((c) => c.can_expand), cameraName);
          const files = await walk(browse, sub?.media_content_id ?? prefs.folder);
          const all = files.map(toFileClip).filter((c): c is FileClip => !!c);
          const mine = sortClips(forCamera(all, cameraName, !!sub));
          if (mine.length) {
            const clips: Clip[] = mine.map((f) => ({ id: f.id, date: f.date, start: f.start, duration: null, triggers: [], kept: f.kept, file: f }));
            return done({ phase: 'ready', source: 'folder', clips, days: [...new Set(clips.map((c) => c.date))] });
          }
        } catch (e) {
          if (!prefs.folder.startsWith(REOLINK_ROOT)) return done({ phase: 'error', message: e instanceof Error ? e.message : String(e) });
        }
      }

      // 2. the camera's own storage, through the Reolink integration
      try {
        const root = await browse(REOLINK_ROOT);
        const cam = matchCameraNode(root.children ?? [], cameraName);
        if (!cam) return done({ phase: 'none', reason: prefs.folder ? `No recordings found for ${cameraName} in ${prefs.folderTitle ?? 'the recordings folder'}.` : `No recordings found for ${cameraName}. Add your recordings folder in Settings → Recordings, or record to the camera's SD card.` });
        const resNode = pickResolution((await browse(cam.media_content_id)).children ?? [], prefs.quality);
        if (!resNode) return done({ phase: 'none', reason: 'This camera has no recordings.' });
        const days = parseDays((await browse(resNode.media_content_id)).children ?? []);
        if (!days.length) return done({ phase: 'none', reason: 'No recordings in the last 31 days.' });
        done({ phase: 'ready', source: 'camera', clips: [], days: days.map((d) => d.date), reolinkDays: days });
      } catch {
        done({ phase: 'none', reason: prefs.folder ? `No recordings found for ${cameraName}.` : `No recordings found for ${cameraName}. Add your recordings folder in Settings → Recordings.` });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const days = state.phase === 'ready' ? state.days : [];

  // camera storage: fetch each shown day's clips (once)
  const reolinkDays = state.phase === 'ready' && state.source === 'camera' ? (state.reolinkDays ?? []).slice(0, shownDays) : [];
  const toFetch = reolinkDays.filter((d) => !dayClips[d.date]).map((d) => d.id).join(',');
  useEffect(() => {
    if (!toFetch) return;
    let cancelled = false;
    const wanted = reolinkDays.filter((d) => !dayClips[d.date]);
    for (const d of wanted) {
      (async () => {
        const nodes = (await browse(d.id)).children ?? [];
        // NVRs group a day's clips by trigger
        const extra = await Promise.all(triggerFolders(nodes).map(async (f) => parseClips((await browse(f.id)).children ?? [], f.trigger)));
        const merged = mergeClips([parseClips(nodes), ...extra]);
        if (!cancelled) setDayClips((m) => ({ ...m, [d.date]: merged.map((c) => ({ ...c, date: d.date })) }));
      })().catch(() => !cancelled && setDayClips((m) => ({ ...m, [d.date]: 'error' })));
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toFetch, browse]);

  /** every day, newest first, with its clips (camera storage: as far as loaded) */
  const timeline: { date: string; clips: Clip[] | 'loading' | 'error' }[] = useMemo(() => {
    if (state.phase !== 'ready') return [];
    if (state.source === 'folder') return state.days.map((date) => ({ date, clips: state.clips.filter((c) => c.date === date) }));
    return (state.reolinkDays ?? []).slice(0, shownDays).map((d) => ({ date: d.date, clips: dayClips[d.date] ?? 'loading' }));
  }, [state, dayClips, shownDays]);
  const hasMore = state.phase === 'ready' && state.source === 'camera' && shownDays < (state.reolinkDays?.length ?? 0);
  const loadMore = useCallback(() => setShownDays((n) => n + 2), []);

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
      return { ...s, clips, days: [...new Set(clips.map((c) => c.date))] };
    });

  const isFolder = state.phase === 'ready' && state.source === 'folder';
  /** keeping needs the recordings script in Home Assistant; deleting works without it */
  const canKeep = demo || (isFolder && hasCommand);
  const canDelete = demo || isFolder;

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
    days,
    timeline,
    hasMore,
    loadMore,
    resolve,
    keep,
    remove,
    canKeep,
    canDelete,
    needsScript: isFolder && !hasCommand && !demo,
    busy,
    source: state.phase === 'ready' ? state.source : null,
    refresh: () => setReload((n) => n + 1),
  };
}
