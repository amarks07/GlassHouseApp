/**
 * Reolink gives each camera two Home Assistant entities: "Fluent" (sub stream, low res,
 * light) and "Clear" (main stream, full res). Tiles play the Fluent stream so several can run
 * at once; the full-screen view plays Clear. Pure; tested in tests/cameraStreams.test.mjs.
 */
export type StreamQuality = 'fluent' | 'clear';

export function streamEntityFor(id: string, available: (id: string) => boolean, want: StreamQuality): string {
  const m = id.match(/^(camera\..+)_(fluent|clear)$/);
  if (!m || m[2] === want) return id;
  const sibling = `${m[1]}_${want}`;
  return available(sibling) ? sibling : id;
}

/** Wait before asking Home Assistant for a fresh stream after one fails (grows, capped). */
export function retryDelay(attempt: number): number {
  return Math.min(30_000, 3000 * 2 ** Math.max(0, attempt));
}
