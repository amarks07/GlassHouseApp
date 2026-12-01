import { Image } from 'expo-image';
import { View } from 'react-native';

import { Icon, iconNames, type IconName } from '@/components/Icon';
import { colors } from '@/theme';
import type { InstalledApp } from './manifest';

export function AppIcon({ app, size = 48 }: { app: InstalledApp; size?: number }) {
  const icon = app.manifest.icon;
  const builtin = icon && iconNames.includes(icon as IconName);
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.28, overflow: 'hidden', backgroundColor: app.manifest.color ?? colors.blue, alignItems: 'center', justifyContent: 'center' }}>
      {icon && !builtin ? (
        <Image source={{ uri: icon }} style={{ width: size, height: size }} contentFit="cover" accessibilityIgnoresInvertColors />
      ) : (
        <Icon name={(builtin ? icon : 'puzzle') as IconName} size={size * 0.5} color="#fff" />
      )}
    </View>
  );
}
