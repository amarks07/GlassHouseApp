import { useColorScheme } from 'react-native';

import { palettes, type Palette } from '@/theme';
import { useSettings } from './settings';

/** Current light/dark palette, from the Appearance setting (System follows the device). */
export function usePalette(): Palette {
  const { settings } = useSettings();
  const system = useColorScheme();
  const scheme = settings.theme === 'system' ? (system === 'light' ? 'light' : 'dark') : settings.theme;
  return palettes[scheme];
}
