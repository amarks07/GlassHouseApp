import { useColorScheme } from 'react-native';

import { palettes, type Palette } from '@/theme';
import { useLook } from './look';

/** Current light/dark palette, from the Appearance setting (System follows the device). */
export function usePalette(): Palette {
  const look = useLook();
  const system = useColorScheme();
  const scheme = look.theme === 'system' ? (system === 'light' ? 'light' : 'dark') : look.theme;
  return palettes[scheme];
}
