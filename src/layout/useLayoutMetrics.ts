import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PHONE_COLUMNS, type Breakpoint } from './engine';
import { useSettings } from '@/state/settings';

export const RAIL_WIDTH = 96;

/**
 * One app, three layouts. The breakpoint is chosen from the window width (dp):
 *   phone  shortest side < 600 → 2 columns, bottom tab bar, bottom sheets
 *   tablet < 1000  → 4 columns (tablet portrait), side rail, centered popups
 *   wall  ≥ 1000   → 8 columns (tablet landscape / wall display)
 */
export function breakpointFor(width: number, height = width): Breakpoint {
  // a phone stays a phone when rotated (e.g. watching a camera in landscape)
  if (Math.min(width, height) < 600) return 'phone';
  if (width < 1000) return 'tablet';
  return 'wall';
}

export function useLayoutMetrics() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const bp = breakpointFor(width, height);
  // phones are always two columns; the column setting applies to tablets and wall displays
  const cols = bp === 'phone' ? PHONE_COLUMNS : settings.columns;
  const rail = bp !== 'phone';
  const contentWidth = width - (rail ? RAIL_WIDTH + insets.left : 0) - insets.right;
  const pad = bp === 'phone' ? 16 : 24;
  const gap = bp === 'phone' ? 12 : 14;
  const cell = Math.floor((contentWidth - pad * 2 - gap * (cols - 1)) / cols);
  // phones use shorter rows (compact tiles); larger screens use square cells
  const rowH = bp === 'phone' ? Math.round(cell * 0.62) : cell;
  // Phones keep a band at the top clear for the status bar, camera cutout and notification icons,
  // even in fullscreen where the system reports no inset.
  const topInset = bp === 'phone' ? Math.max(insets.top, 34) : insets.top;
  return { width, height, bp, cols, rail, contentWidth, pad, gap, cell, rowH, insets, topInset, isPhone: bp === 'phone' };
}

export const breakpointLabel: Record<Breakpoint, string> = { phone: 'Phone', tablet: 'Tablet', wall: 'Wall' };
