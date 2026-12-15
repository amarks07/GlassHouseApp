/**
 * Reolink recordings through Home Assistant's media browser. The Reolink integration lists
 * them as camera → resolution → day → clip:
 *   CAM|entry|channel
 *   RES|entry|channel|sub|main
 *   DAY|entry|channel|stream|year|month|day
 *   FILE|entry|channel|stream|file|start|end   (playable; "resolve" gives a video URL)
 * Pure; tested in tests/recordings.test.mjs.
 */

export const REOLINK_ROOT = 'media-source://reolink';

export interface BrowseNode {
  title: string;
  media_content_id: string;
  can_play?: boolean;
  can_expand?: boolean;
  children?: BrowseNode[];
}

export type Quality = 'sub' | 'main';

export interface RecDay {
  id: string;
  /** local date, yyyy-mm-dd */
  date: string;
}

export interface Clip {
  id: string;
  /** "15:04:51" as Home Assistant lists it */
  start: string;
  /** seconds, when known */
  duration: number | null;
  /** what triggered it (Person, Vehicle, Motion…) */
  triggers: string[];
}

const ident = (mediaId: string) => decodeURIComponent(mediaId.replace(/^media-source:\/\/reolink\/?/, ''));

/** Normalized name for matching a camera entity to the media browser's device name. */
export function cameraKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(fluent|clear|snapshots?|camera|cam)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** The media-browser camera node for a camera, by name (one Reolink camera: that one). */
export function matchCameraNode(nodes: BrowseNode[], cameraName: string): BrowseNode | null {
  const cams = nodes.filter((n) => ident(n.media_content_id).startsWith('CAM|'));
  if (!cams.length) return null;
  const want = cameraKey(cameraName);
  const exact = cams.find((n) => cameraKey(n.title) === want);
  if (exact) return exact;
  const partial = cams.find((n) => {
    const k = cameraKey(n.title);
    return !!k && !!want && (k.includes(want) || want.includes(k));
  });
  if (partial) return partial;
  return cams.length === 1 ? cams[0] : null;
}

/** The resolution folder to use (low resolution plays faster; high for detail). */
export function pickResolution(nodes: BrowseNode[], quality: Quality): BrowseNode | null {
  const res = nodes.filter((n) => ident(n.media_content_id).startsWith('RES|'));
  const stream = (n: BrowseNode) => ident(n.media_content_id).split('|')[3];
  return res.find((n) => stream(n) === quality) ?? res.find((n) => !stream(n).startsWith('autotrack')) ?? res[0] ?? null;
}

export function parseDays(nodes: BrowseNode[]): RecDay[] {
  const out: RecDay[] = [];
  for (const n of nodes) {
    const parts = ident(n.media_content_id).split('|');
    if (parts[0] !== 'DAY' || parts.length < 7) continue;
    const [y, m, d] = parts.slice(4, 7).map(Number);
    if (!y || !m || !d) continue;
    out.push({ id: n.media_content_id, date: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

function seconds(dur: string): number | null {
  const parts = dur.split(':').map(Number);
  if (parts.some((x) => Number.isNaN(x))) return null;
  return parts.reduce((acc, x) => acc * 60 + x, 0);
}

/**
 * Clips from a day folder, newest first. Titles look like "15:04:51 0:00:32" with any
 * triggers after ("15:04:51 0:00:32 Person Vehicle"). NVRs group clips by trigger in
 * sub-folders ("EVE|…"); pass those folders' clips in with `trigger`.
 */
export function parseClips(nodes: BrowseNode[], trigger?: string): Clip[] {
  const out: Clip[] = [];
  for (const n of nodes) {
    if (!ident(n.media_content_id).startsWith('FILE|')) continue;
    const m = n.title.trim().match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s*(\d+:\d{2}:\d{2}(?:\.\d+)?)?\s*(.*)$/);
    const start = m?.[1] ?? n.title;
    const duration = m?.[2] ? seconds(m[2].split('.')[0]) : null;
    const rest = (m?.[3] ?? '').split(/[\s,]+/).filter(Boolean).map((t) => t[0].toUpperCase() + t.slice(1).toLowerCase());
    const triggers = [...new Set([...(trigger ? [trigger] : []), ...rest])];
    out.push({ id: n.media_content_id, start, duration, triggers });
  }
  // merge trigger folders that list the same clip
  const byId = new Map<string, Clip>();
  for (const c of out) {
    const prev = byId.get(c.id);
    byId.set(c.id, prev ? { ...prev, triggers: [...new Set([...prev.triggers, ...c.triggers])] } : c);
  }
  return [...byId.values()].sort((a, b) => toSec(b.start) - toSec(a.start));
}

const toSec = (t: string) => t.split(':').map(Number).reduce((acc, x) => acc * 60 + (x || 0), 0);

/** NVR trigger folders inside a day ("EVE|…"), with their trigger names. */
export function triggerFolders(nodes: BrowseNode[]): { id: string; trigger: string }[] {
  return nodes.filter((n) => ident(n.media_content_id).startsWith('EVE|')).map((n) => ({ id: n.media_content_id, trigger: n.title.trim() }));
}

/** "Today", "Yesterday", or "Mon 14 Dec" — `today` is the local yyyy-mm-dd. */
export function dayLabel(date: string, today: string): string {
  if (date === today) return 'Today';
  const t = new Date(`${today}T12:00:00`);
  t.setDate(t.getDate() - 1);
  const y = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  if (date === y) return 'Yesterday';
  const d = new Date(`${date}T12:00:00`);
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "3:04 PM" from "15:04:51". */
export function clipTime(start: string): string {
  const [h, m] = start.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return start;
  const d = new Date(2000, 0, 1, h, m);
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** "0:32", "2:05", "1:02:10" */
export function clipLength(sec: number | null): string {
  if (sec === null) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** A resolved URL from Home Assistant can be relative to the server. */
export function absoluteUrl(url: string, haUrl: string): string {
  return /^https?:\/\//i.test(url) ? url : `${haUrl.replace(/\/+$/, '')}${url.startsWith('/') ? '' : '/'}${url}`;
}

/** One list from several (a day's clips plus its trigger folders), merged and newest first. */
export function mergeClips(lists: Clip[][]): Clip[] {
  const byId = new Map<string, Clip>();
  for (const c of lists.flat()) {
    const prev = byId.get(c.id);
    byId.set(c.id, prev ? { ...prev, triggers: [...new Set([...prev.triggers, ...c.triggers])] } : c);
  }
  return [...byId.values()].sort((a, b) => toSec(b.start) - toSec(a.start));
}
