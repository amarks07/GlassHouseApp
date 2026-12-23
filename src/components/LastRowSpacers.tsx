import { View, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Empty cells that finish the last row of a wrapping tile list, so its tiles stay as wide as the rest
 * instead of growing into the gap. Put it after the tiles, with the same sizing style they use.
 */
export function LastRowSpacers({ count, columns, style }: { count: number; columns: number; style: StyleProp<ViewStyle> }) {
  const missing = (columns - (count % columns)) % columns;
  return Array.from({ length: missing }, (_, i) => <View key={i} pointerEvents="none" style={style} />);
}
