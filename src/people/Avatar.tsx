import { Image } from 'expo-image';
import { View } from 'react-native';

import { T } from '@/components/controls';
import { useHass } from '@/ha/HomeAssistantProvider';
import { colors } from '@/theme';

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** A person's Home Assistant picture, or their initials. Decorative: say the name next to it. */
export function Avatar({ name, picture, size = 40 }: { name: string; picture?: string | null; size?: number }) {
  const { haUrl } = useHass();
  const uri = picture ? (/^https?:/.test(picture) ? picture : `${haUrl.replace(/\/$/, '')}${picture}`) : null;
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: colors.blueStrong, alignItems: 'center', justifyContent: 'center' }}>
      {uri ? (
        <Image source={{ uri }} style={{ width: size, height: size }} contentFit="cover" />
      ) : (
        <T v="body" style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.38 }}>
          {initials(name)}
        </T>
      )}
    </View>
  );
}
