/**
 * Picking which camera entity to stream. Reolink gives each camera several Home Assistant
 * entities: "Fluent" (sub stream, low res, light), "Clear" (main stream, full res) and
 * snapshot-only "Snapshots fluent/clear" ones that can't stream at all. Tiles play Fluent so
 * several can run at once; the full-screen view plays Clear. The Cameras tab shows one tile
 * per physical camera. Pure; tested in tests/cameraStreams.test.mjs.
 */
export type StreamQuality = 'fluent' | 'clear';

export type CamInfo = {
  id: string;
  /** Home Assistant device the entity belongs to */
  device?: string;
  /** supports streaming (supported_features & 2) */
  stream: boolean;
  available: boolean;
};

const STREAM_FEATURE = 2;
export const canStream = (supportedFeatures: unknown) => (Number(supportedFeatures) & STREAM_FEATURE) !== 0;

const stem = (id: string) => id.replace(/_(snapshots?_)?(fluent|clear|sub|main)$/, '');
const isSnapshotOnlyName = (id: string) => /_snapshots?_(fluent|clear)$/.test(id);

/** Entities that show the same physical camera as `id` (itself included). */
function siblings(id: string, cams: CamInfo[]): CamInfo[] {
  const me = cams.find((c) => c.id === id);
  if (me?.device) return cams.filter((c) => c.device === me.device);
  const s = stem(id);
  return cams.filter((c) => c.id === id || (!c.device && stem(c.id) === s));
}

function score(c: CamInfo, want: StreamQuality): number {
  let n = 0;
  if (c.stream) n += 100;
  if (c.available) n += 50;
  if (!isSnapshotOnlyName(c.id)) n += 20;
  if (c.id.endsWith(`_${want}`)) n += 10;
  return n;
}

/** The entity to stream for `id` at the wanted quality (itself if nothing better exists). */
export function streamEntityFor(id: string, cams: CamInfo[], want: StreamQuality): string {
  const pool = siblings(id, cams).filter((c) => c.stream && c.available);
  if (!pool.length) return id;
  return pool.reduce((best, c) => (score(c, want) > score(best, want) ? c : best)).id;
}

/** One entity per physical camera, keeping the order given (first appearance wins the slot). */
export function oneTilePerCamera(ids: string[], cams: CamInfo[]): string[] {
  const byId = new Map(cams.map((c) => [c.id, c]));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const group = siblings(id, cams);
    const key = byId.get(id)?.device ?? `stem:${stem(id)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // the slot shows the camera's best tile entity (live Fluent over snapshot-only ones)
    const best = group.reduce((b, c) => (score(c, 'fluent') > score(b, 'fluent') ? c : b), byId.get(id) ?? { id, stream: false, available: true });
    out.push(best.id);
  }
  return out;
}

/** Wait before asking Home Assistant for a fresh stream after one fails (grows, capped). */
export function retryDelay(attempt: number): number {
  return Math.min(30_000, 3000 * 2 ** Math.max(0, attempt));
}
