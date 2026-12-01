/**
 * Pure grid layout engine (no React). Items live on a fixed number of columns
 * and an unbounded number of rows. After every change the layout is compacted
 * upward so there are no floating gaps, like gridstack / react-grid-layout.
 */

export interface GridItem {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Breakpoint = 'phone' | 'tablet' | 'wall';

export const BREAKPOINTS: Breakpoint[] = ['phone', 'tablet', 'wall'];
export const MIN_COLUMNS = 2;
export const MAX_COLUMNS = 16;
export const DEFAULT_COLUMNS = 8;

export const MAX_TILE_ROWS = 6;
/** Phones always use two columns. */
export const PHONE_COLUMNS = 2;

/** Tallest tile allowed; grows with the column count so tiles keep their shape on denser grids. */
export function maxTileRows(cols: number): number {
  return Math.max(MAX_TILE_ROWS, Math.round((MAX_TILE_ROWS * cols) / DEFAULT_COLUMNS));
}

export function collides(a: GridItem, b: GridItem): boolean {
  if (a.id === b.id) return false;
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function sortByPosition(items: GridItem[]): GridItem[] {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x);
}

export function clampItem(item: GridItem, cols: number): GridItem {
  const w = Math.max(1, Math.min(item.w, cols));
  const h = Math.max(1, Math.min(item.h, maxTileRows(cols)));
  const x = Math.max(0, Math.min(item.x, cols - w));
  const y = Math.max(0, item.y);
  return { ...item, x, y, w, h };
}

/**
 * Push colliding items down, then float everything up.
 * `pinnedId` keeps its position; everything else yields to it.
 */
export function resolve(items: GridItem[], cols: number, pinnedId?: string): GridItem[] {
  const pinned = pinnedId ? items.find((i) => i.id === pinnedId) : undefined;
  const placed: GridItem[] = pinned ? [clampItem(pinned, cols)] : [];
  for (const raw of sortByPosition(items.filter((i) => i.id !== pinnedId))) {
    let item = clampItem(raw, cols);
    while (placed.some((p) => collides(item, p))) item = { ...item, y: item.y + 1 };
    placed.push(item);
  }
  return compact(placed, cols, pinnedId);
}

/** Move every item as far up as it can go without overlapping. */
export function compact(items: GridItem[], cols: number, pinnedId?: string): GridItem[] {
  const out: GridItem[] = [];
  const pinned = pinnedId ? items.find((i) => i.id === pinnedId) : undefined;
  if (pinned) out.push(pinned);
  for (const raw of sortByPosition(items.filter((i) => i.id !== pinnedId))) {
    let item = clampItem(raw, cols);
    while (item.y > 0) {
      const up = { ...item, y: item.y - 1 };
      if (out.some((p) => collides(up, p))) break;
      item = up;
    }
    out.push(item);
  }
  return sortByPosition(out);
}

export function moveItem(items: GridItem[], id: string, x: number, y: number, cols: number): GridItem[] {
  const next = items.map((i) => (i.id === id ? { ...i, x, y } : i));
  return resolve(next, cols, id);
}

export function resizeItem(items: GridItem[], id: string, w: number, h: number, cols: number): GridItem[] {
  const next = items.map((i) => (i.id === id ? { ...i, w, h } : i));
  return resolve(next, cols, id);
}

export function removeItem(items: GridItem[], id: string, cols: number): GridItem[] {
  return compact(items.filter((i) => i.id !== id), cols);
}

/** First free position (top-left scan) for a w×h item. */
export function findFreeSpot(items: GridItem[], w: number, h: number, cols: number): { x: number; y: number } {
  const ww = Math.min(w, cols);
  for (let y = 0; y < 500; y++) {
    for (let x = 0; x + ww <= cols; x++) {
      const probe = { id: '__probe__', x, y, w: ww, h };
      if (!items.some((i) => collides(probe, i))) return { x, y };
    }
  }
  return { x: 0, y: rows(items) };
}

export function addItem(items: GridItem[], id: string, w: number, h: number, cols: number): GridItem[] {
  const ww = Math.min(w, cols);
  const spot = findFreeSpot(items, ww, h, cols);
  return compact([...items, { id, ...spot, w: ww, h }], cols);
}

export function rows(items: GridItem[]): number {
  return items.reduce((m, i) => Math.max(m, i.y + i.h), 0);
}

/**
 * Derive a layout for another column count from the wall layout, keeping
 * reading order (top-to-bottom, left-to-right). `sizer` picks each tile's new size.
 */
export function reflow(
  items: GridItem[],
  toCols: number,
  sizer: (item: GridItem) => { w: number; h: number } = (i) => ({ w: Math.min(i.w, toCols), h: i.h }),
): GridItem[] {
  let out: GridItem[] = [];
  for (const item of sortByPosition(items)) {
    const { w, h } = sizer(item);
    out = addItem(out, item.id, Math.min(Math.max(1, w), toCols), Math.max(1, h), toCols);
  }
  return out;
}

/** Convert a pointer position (px, relative to grid origin) to a cell. */
export function pointToCell(px: number, py: number, pitchX: number, pitchY: number): { x: number; y: number } {
  return { x: Math.max(0, Math.round(px / pitchX)), y: Math.max(0, Math.round(py / pitchY)) };
}

/**
 * Re-fit a layout made for `fromCols` columns onto `toCols` columns: positions and
 * sizes scale by the same factor so the arrangement fills the new width and keeps
 * its proportions (8 → 16 columns doubles every tile). Overlaps from rounding are
 * pushed down and the result is compacted.
 */
export function scaleLayout(items: GridItem[], fromCols: number, toCols: number): GridItem[] {
  if (fromCols === toCols || fromCols <= 0) return compact(items, toCols);
  const f = toCols / fromCols;
  const scaled = sortByPosition(items).map((i) => {
    const w = Math.max(1, Math.min(toCols, Math.round(i.w * f)));
    return {
      id: i.id,
      w,
      h: Math.max(1, Math.round(i.h * f)),
      x: Math.max(0, Math.min(toCols - w, Math.round(i.x * f))),
      y: Math.max(0, Math.round(i.y * f)),
    };
  });
  return resolve(scaled, toCols);
}

/** Scale a size preset authored for the default 8-column grid. */
export function scaleSize(size: { w: number; h: number }, cols: number): { w: number; h: number } {
  const f = cols / DEFAULT_COLUMNS;
  return { w: Math.max(1, Math.min(cols, Math.round(size.w * f))), h: Math.max(1, Math.round(size.h * f)) };
}
