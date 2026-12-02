// "Organize it for me": arrange a dashboard's widgets into a tidy, centered grid.
// Pure (no React) and unit-tested in tests/organize.test.mjs.
import { DEFAULT_COLUMNS, compact, findFreeSpot, rows, scaleSize, type GridItem } from './engine.ts';

export interface OrganizeInput {
  id: string;
  type: string;
  /** high priority widgets are bigger and placed first */
  priority?: boolean;
  /** a size the user set by resizing in the preview (grid cells at the current column count) */
  size?: Size;
}

export type Size = { w: number; h: number };

/** Sizes on the standard 8-column grid: [normal, high priority]. */
const SIZES: Record<string, [Size, Size]> = {
  camera: [{ w: 2, h: 2 }, { w: 4, h: 3 }],
  weather: [{ w: 2, h: 2 }, { w: 4, h: 3 }],
  scenes: [{ w: 2, h: 2 }, { w: 4, h: 2 }],
  group: [{ w: 2, h: 2 }, { w: 4, h: 2 }],
  lightGroup: [{ w: 2, h: 2 }, { w: 4, h: 3 }],
  lightFaders: [{ w: 4, h: 3 }, { w: 6, h: 3 }],
  buttonList: [{ w: 2, h: 3 }, { w: 4, h: 3 }],
  externalApp: [{ w: 2, h: 2 }, { w: 4, h: 2 }],
  light: [{ w: 2, h: 1 }, { w: 4, h: 2 }],
  lock: [{ w: 2, h: 1 }, { w: 2, h: 2 }],
  cover: [{ w: 2, h: 1 }, { w: 2, h: 2 }],
  climate: [{ w: 2, h: 1 }, { w: 2, h: 2 }],
  app: [{ w: 1, h: 1 }, { w: 2, h: 2 }],
  entity: [{ w: 1, h: 1 }, { w: 2, h: 2 }],
};

/** Phones have two columns: most tiles are half or full width. */
const PHONE_SIZES: Record<string, [Size, Size]> = {
  camera: [{ w: 2, h: 2 }, { w: 2, h: 3 }],
  weather: [{ w: 2, h: 1 }, { w: 2, h: 2 }],
  scenes: [{ w: 2, h: 2 }, { w: 2, h: 2 }],
  group: [{ w: 2, h: 2 }, { w: 2, h: 2 }],
  lightGroup: [{ w: 2, h: 2 }, { w: 2, h: 3 }],
  lightFaders: [{ w: 2, h: 3 }, { w: 2, h: 4 }],
  buttonList: [{ w: 2, h: 2 }, { w: 2, h: 3 }],
  externalApp: [{ w: 2, h: 2 }, { w: 2, h: 3 }],
  light: [{ w: 1, h: 1 }, { w: 2, h: 2 }],
  lock: [{ w: 1, h: 1 }, { w: 2, h: 1 }],
  cover: [{ w: 1, h: 1 }, { w: 2, h: 1 }],
  climate: [{ w: 2, h: 1 }, { w: 2, h: 1 }],
  app: [{ w: 1, h: 1 }, { w: 1, h: 1 }],
  entity: [{ w: 1, h: 1 }, { w: 2, h: 1 }],
};

/** Widgets that belong together sit together: overview, cameras, lights, climate, doors, apps. */
const SECTION: Record<string, number> = {
  weather: 0,
  scenes: 0,
  group: 0,
  camera: 1,
  lightGroup: 2,
  lightFaders: 2,
  buttonList: 4,
  light: 2,
  climate: 3,
  lock: 4,
  cover: 4,
  externalApp: 5,
  app: 5,
  entity: 5,
};

export function organizedSize(type: string, priority: boolean, cols: number): Size {
  if (cols <= 2) {
    const [n, p] = PHONE_SIZES[type] ?? [{ w: 1, h: 1 }, { w: 2, h: 1 }];
    return priority ? p : n;
  }
  const [n, p] = SIZES[type] ?? [{ w: 2, h: 1 }, { w: 2, h: 2 }];
  const s = scaleSize(priority ? p : n, cols);
  return { w: Math.min(cols, s.w), h: s.h };
}

/** The size a widget gets in the organized layout: yours if you resized it, else the preset. */
export function sizeFor(w: OrganizeInput, cols: number): Size {
  if (w.size) return { w: Math.max(1, Math.min(cols, Math.round(w.size.w))), h: Math.max(1, Math.round(w.size.h)) };
  return organizedSize(w.type, !!w.priority, cols);
}

/** Default order: high-priority widgets first, then by section, keeping your order inside a section. */
export function defaultOrder(widgets: OrganizeInput[]): string[] {
  return widgets
    .map((w, i) => ({ ...w, i }))
    .sort((a, b) => Number(!!b.priority) - Number(!!a.priority) || (SECTION[a.type] ?? 9) - (SECTION[b.type] ?? 9) || a.i - b.i)
    .map((w) => w.id);
}

/** First-fit packing on `width` columns, in the given order: small tiles pair up in the gaps big ones leave. */
function pack(widgets: OrganizeInput[], order: string[], width: number, cols: number): GridItem[] {
  const byId = new Map(widgets.map((w) => [w.id, w]));
  const seq = [...order.filter((id) => byId.has(id)), ...widgets.map((w) => w.id).filter((id) => !order.includes(id))];
  const placed: GridItem[] = [];
  for (const id of seq) {
    const w = byId.get(id)!;
    const size = sizeFor(w, cols);
    const ww = Math.min(size.w, width);
    const spot = findFreeSpot(placed, ww, size.h, width);
    placed.push({ id, x: spot.x, y: spot.y, w: ww, h: size.h });
  }
  return compact(placed, width);
}

/**
 * Arrange widgets into one centred block:
 *  1. order: yours if given (from dragging in the preview), otherwise priority → section
 *  2. pick the block width: when the screen height is known, the width whose block fills the
 *     screen most evenly in both directions (so it sits in the middle with even margins);
 *     otherwise the full width
 *  3. centre the block across the grid, and centre a short last row inside the block
 * Vertical centring is done by the screen, which knows its height (see blockRows()).
 */
export function organizeLayout(widgets: OrganizeInput[], cols: number, opts: { order?: string[]; availableRows?: number } = {}): GridItem[] {
  if (!widgets.length) return [];
  const order = opts.order ?? defaultOrder(widgets);
  let width = cols;
  if (opts.availableRows && cols > 2) {
    const minW = Math.max(...widgets.map((w) => sizeFor(w, cols).w));
    let best: { w: number; score: number } | null = null;
    for (let w = minW; w <= cols; w++) {
      const r = rows(pack(widgets, order, w, cols));
      const fits = r <= opts.availableRows;
      // even fill: the block's share of the width ≈ its share of the height; wider wins ties
      const score = (fits ? 0 : 10) + Math.abs(w / cols - r / opts.availableRows) - w * 0.001;
      if (!best || score < best.score) best = { w, score };
    }
    width = best!.w;
  }
  let placed = pack(widgets, order, width, cols);
  // the block is as wide as the tiles actually reach (can be less than the width it was packed in)
  const blockW = Math.max(...placed.map((i) => i.x + i.w));

  // centre a short last row inside the block
  const lastY = Math.max(...placed.map((i) => i.y));
  const band = placed.filter((i) => i.y === lastY);
  const intruders = placed.filter((i) => i.y < lastY && i.y + i.h > lastY);
  if (!intruders.length && band.length) {
    const left = Math.min(...band.map((i) => i.x));
    const right = Math.max(...band.map((i) => i.x + i.w));
    const shift = Math.floor((blockW - (right - left)) / 2) - left;
    if (shift !== 0) placed = placed.map((i) => (i.y === lastY ? { ...i, x: i.x + shift } : i));
  }

  // centre the block across the full grid
  const offset = Math.floor((cols - blockW) / 2);
  if (offset > 0) placed = placed.map((i) => ({ ...i, x: i.x + offset }));
  return placed.sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Move `id` to where `targetId` is in the order (used while dragging in the preview). */
export function reorder(order: string[], id: string, targetId: string): string[] {
  if (id === targetId) return order;
  const without = order.filter((x) => x !== id);
  const at = without.indexOf(targetId);
  const from = order.indexOf(id);
  const to = order.indexOf(targetId);
  // dragging forward drops after the target, backward drops before it
  without.splice(from < to ? at + 1 : at, 0, id);
  return without;
}

export const ORGANIZE_BASE_COLUMNS = DEFAULT_COLUMNS;
