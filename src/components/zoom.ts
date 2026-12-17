/**
 * Pinch-to-zoom maths for the camera view (transform origin = the view's centre).
 * Pure; tested in tests/zoom.test.mjs.
 */
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 5;
export const DOUBLE_TAP_ZOOM = 2.5;

export interface Zoom {
  s: number;
  x: number;
  y: number;
}
export const NO_ZOOM: Zoom = { s: 1, x: 0, y: 0 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Keep the zoomed picture covering the view (no empty edges). */
export function bound(z: Zoom, w: number, h: number): Zoom {
  const s = clamp(z.s, MIN_ZOOM, MAX_ZOOM);
  const mx = ((s - 1) * w) / 2;
  const my = ((s - 1) * h) / 2;
  return { s, x: clamp(z.x, -mx, mx), y: clamp(z.y, -my, my) };
}

/**
 * Zoom from `start` by `factor`, keeping the point under the fingers (focal, in view
 * coordinates) where it is.
 */
export function pinch(start: Zoom, factor: number, focalX: number, focalY: number, w: number, h: number): Zoom {
  const s = clamp(start.s * factor, MIN_ZOOM, MAX_ZOOM);
  const k = s / start.s;
  const fx = focalX - w / 2;
  const fy = focalY - h / 2;
  return bound({ s, x: fx - (fx - start.x) * k, y: fy - (fy - start.y) * k }, w, h);
}

/** Drag the zoomed picture around. */
export function pan(start: Zoom, dx: number, dy: number, w: number, h: number): Zoom {
  return bound({ ...start, x: start.x + dx, y: start.y + dy }, w, h);
}

/** Double tap: zoom in on the tapped point, or back out when zoomed. */
export function doubleTap(current: Zoom, x: number, y: number, w: number, h: number): Zoom {
  if (current.s > 1.05) return NO_ZOOM;
  return pinch(NO_ZOOM, DOUBLE_TAP_ZOOM, x, y, w, h);
}
