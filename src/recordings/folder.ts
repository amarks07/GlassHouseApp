/**
 * Recordings saved as files (a NAS share added to Home Assistant's media, e.g. Reolink's FTP
 * upload). Browsed through Home Assistant's media browser
 * ("media-source://media_source/<dir>/<path>"), played with "resolve", deleted with
 * media_source/local_source/remove. Clips you keep are moved into a "Saved" folder beside
 * them (by the Glass House recordings script), which the clean-up skips.
 * Pure; tested in tests/recordings.test.mjs.
 */
import { cameraKey, type BrowseNode } from './reolink.ts';

export const KEEP_FOLDER = 'Saved';
const VIDEO = /\.(mp4|mkv|mov|avi|m4v|ts|flv|webm)$/i;

export interface FileClip {
  id: string;
  /** path under the media folder, e.g. "Reolink/Front Door/2026/12/14/Front Door_00_20261214150451.mp4" */
  path: string;
  name: string;
  /** local date yyyy-mm-dd */
  date: string;
  /** "15:04:51" */
  start: string;
  /** inside a "Saved" folder: the clean-up never deletes it */
  kept: boolean;
}

/** media-source://media_source/<dir>/<path> → { dir, path } */
export function splitMediaId(id: string): { dir: string; path: string } | null {
  const m = id.match(/^media-source:\/\/media_source\/([^/]+)\/?(.*)$/);
  if (!m) return null;
  return { dir: m[1], path: decodeURIComponent(m[2]) };
}

export const isVideoFile = (n: BrowseNode) => VIDEO.test(n.title) || VIDEO.test(n.media_content_id);

/**
 * When a clip was recorded, from its file name ("…_20261214150451.mp4",
 * "2026-12-14_15-04-51.mp4", "RecM01_20261214_150451_150531.mp4") or, failing that, from
 * year/month/day folders in its path.
 */
export function clipWhen(path: string): { date: string; start: string } | null {
  const name = path.split('/').pop() ?? path;
  const pad = (s: string) => s.padStart(2, '0');
  let m = name.match(/(20\d{2})(\d{2})(\d{2})[_T-]?(\d{2})(\d{2})(\d{2})/);
  if (m) return { date: `${m[1]}-${m[2]}-${m[3]}`, start: `${m[4]}:${m[5]}:${m[6]}` };
  m = name.match(/(20\d{2})[-_.](\d{1,2})[-_.](\d{1,2})[ _T-]+(\d{1,2})[-_.:](\d{2})(?:[-_.:](\d{2}))?/);
  if (m) return { date: `${m[1]}-${pad(m[2])}-${pad(m[3])}`, start: `${pad(m[4])}:${m[5]}:${m[6] ?? '00'}` };
  const dirs = path.split('/').slice(0, -1);
  for (let i = 0; i + 2 < dirs.length; i++) {
    if (/^20\d{2}$/.test(dirs[i]) && /^\d{1,2}$/.test(dirs[i + 1]) && /^\d{1,2}$/.test(dirs[i + 2])) {
      const t = name.match(/(\d{2})[-_.:]?(\d{2})[-_.:]?(\d{2})/);
      return { date: `${dirs[i]}-${pad(dirs[i + 1])}-${pad(dirs[i + 2])}`, start: t ? `${t[1]}:${t[2]}:${t[3]}` : '00:00:00' };
    }
  }
  m = dirs.join('/').match(/(20\d{2})(\d{2})(\d{2})/);
  if (m) return { date: `${m[1]}-${m[2]}-${m[3]}`, start: '00:00:00' };
  return null;
}

export function toFileClip(n: BrowseNode): FileClip | null {
  const split = splitMediaId(n.media_content_id);
  if (!split || !isVideoFile(n)) return null;
  const when = clipWhen(split.path);
  if (!when) return null;
  const parts = split.path.split('/');
  return { id: n.media_content_id, path: split.path, name: parts[parts.length - 1], ...when, kept: parts.slice(0, -1).includes(KEEP_FOLDER) };
}

/** Of a recordings folder's sub-folders, the one for this camera (by name), if any. */
export function cameraFolder(folders: BrowseNode[], cameraName: string): BrowseNode | null {
  const want = cameraKey(cameraName);
  if (!want) return null;
  return folders.find((f) => cameraKey(f.title) === want) ?? folders.find((f) => {
    const k = cameraKey(f.title);
    return !!k && (k.includes(want) || want.includes(k));
  }) ?? null;
}

/** Clips that belong to this camera when files from several cameras share a folder. */
export function forCamera(clips: FileClip[], cameraName: string, inCameraFolder: boolean): FileClip[] {
  if (inCameraFolder) return clips;
  const want = cameraKey(cameraName).replace(/ /g, '');
  const named = clips.filter((c) => cameraKey(c.name).replace(/ /g, '').includes(want));
  return named.length ? named : clips;
}

/** Newest first. */
export function sortClips(clips: FileClip[]): FileClip[] {
  return [...clips].sort((a, b) => `${b.date}T${b.start}`.localeCompare(`${a.date}T${a.start}`));
}

/** The file's path on the Home Assistant machine (for the recordings script). */
export function filePath(clip: FileClip, mediaRoot: string, dirRoots: Record<string, string> = {}): string {
  const split = splitMediaId(clip.id);
  const root = (split && dirRoots[split.dir]) || mediaRoot;
  return `${root.replace(/\/+$/, '')}/${clip.path}`;
}

/** Where "keep" moves it / "unkeep" moves it back (for showing the change before it's reloaded). */
export function keptPath(path: string, keep: boolean): string {
  const parts = path.split('/');
  const name = parts.pop()!;
  if (keep) return [...parts, KEEP_FOLDER, name].join('/');
  return parts[parts.length - 1] === KEEP_FOLDER ? [...parts.slice(0, -1), name].join('/') : path;
}

export const mediaIdFor = (dir: string, path: string) => `media-source://media_source/${dir}/${path}`;
