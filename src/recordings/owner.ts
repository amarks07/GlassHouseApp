/**
 * Which camera a recording belongs to, from the names of its folders and file (or the media
 * browser's camera title). Every known camera is considered, so "Front" never claims
 * "Front Door"'s recordings, and a name that fits no camera (or several) belongs to none.
 * Pure; tested in tests/recordings.test.js.
 */
import { KEEP_FOLDER, type FileClip } from './folder.ts';
import { cameraKey } from './reolink.ts';

/** a camera called just "Camera" (or in another script) has an empty key: use its plain name */
const keyOf = (name: string) => cameraKey(name.replace(/_/g, ' ')) || name.trim().toLowerCase();

const hasWords = (text: string, words: string) => ` ${text} `.includes(` ${words} `);

const longest = (names: string[]) => names.reduce<string | null>((best, n) => (!best || keyOf(n).length > keyOf(best).length ? n : best), null);

/** The camera a folder or media-browser title names, if exactly one fits best. */
export function ownerOfTitle(title: string, cameras: string[]): string | null {
  const text = keyOf(title);
  // year, month and day folders
  if (!text || /^\d+$/.test(title.trim())) return cameras.find((c) => c === title) ?? null;
  const exact = cameras.find((c) => keyOf(c) === text);
  if (exact) return exact;
  // "Front Door Area" is Front Door's, even when there's also a camera called Front
  const named = longest(cameras.filter((c) => hasWords(text, keyOf(c))));
  if (named) return named;
  // written without spaces ("FrontDoor")
  const squashed = cameras.find((c) => keyOf(c).replace(/ /g, '') === text.replace(/ /g, ''));
  if (squashed) return squashed;
  // a shorter folder name ("Front" for Front Door), unless it could be several cameras
  if (/^[\d ]+$/.test(text)) return null;
  const shorter = cameras.filter((c) => hasWords(keyOf(c), text));
  return shorter.length === 1 ? shorter[0] : null;
}

/** The camera a file name starts with or mentions ("Front Door_00_20261214150451.mp4"). */
function ownerOfFile(name: string, cameras: string[]): string | null {
  // without the extension and the date and time
  const text = keyOf(name.replace(/\.[a-z0-9]+$/i, '').replace(/\d{6,}/g, ' '));
  const named = longest(cameras.filter((c) => hasWords(text, keyOf(c))));
  if (named) return named;
  const squashed = text.replace(/ /g, '');
  return longest(cameras.filter((c) => keyOf(c).length > 3 && squashed.includes(keyOf(c).replace(/ /g, ''))));
}

/**
 * The camera a file in the recordings folder belongs to: its folders under `root` (the chosen
 * folder's path) decide, closest first, then its own name. With one camera, everything is its.
 */
export function ownerOfClip(clip: Pick<FileClip, 'path' | 'name'>, root: string, cameras: string[]): string | null {
  if (cameras.length === 1) return cameras[0];
  const base = root.replace(/^\/+|\/+$/g, '');
  const under = base && clip.path.startsWith(`${base}/`) ? clip.path.slice(base.length + 1) : clip.path;
  const folders = under.split('/').slice(0, -1).filter((f) => f !== KEEP_FOLDER && !/^\d+$/.test(f));
  for (const f of folders.reverse()) {
    const owner = ownerOfTitle(f, cameras);
    if (owner) return owner;
  }
  return ownerOfFile(clip.name, cameras);
}
