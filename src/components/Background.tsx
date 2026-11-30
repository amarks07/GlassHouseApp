import { Image } from 'expo-image';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { backgroundPresets, type BackgroundPreset } from '@/theme';

export function PresetGradient({ preset, width, height }: { preset: BackgroundPreset; width: number; height: number }) {
  const big = Math.max(width, height);
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id={`base-${preset.id}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={preset.from} />
          <Stop offset="1" stopColor={preset.to} />
        </LinearGradient>
        {preset.blobs.map((b, i) => (
          <RadialGradient
            key={i}
            id={`blob-${preset.id}-${i}`}
            cx={b.x * width}
            cy={b.y * height}
            r={b.r * big}
            gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={b.color} stopOpacity={1} />
            <Stop offset="1" stopColor={b.color} stopOpacity={0} />
          </RadialGradient>
        ))}
      </Defs>
      <Rect x="0" y="0" width={width} height={height} fill={`url(#base-${preset.id})`} />
      {preset.blobs.map((_, i) => (
        <Rect key={i} x="0" y="0" width={width} height={height} fill={`url(#blob-${preset.id}-${i})`} />
      ))}
    </Svg>
  );
}

/** Full-screen wallpaper: a gradient preset or the user's own image, with blur and dim. */
export function Background() {
  const { settings } = useSettings();
  const p = usePalette();
  const { width, height } = useWindowDimensions();
  // light mode washes the wallpaper out to pastel; the Dim slider adds more wash
  const veil =
    p.scheme === 'light'
      ? `rgba(255,255,255,${0.42 + settings.backgroundDim * 0.5})`
      : `rgba(0,0,0,${settings.backgroundDim})`;
  const preset = backgroundPresets.find((p) => p.id === settings.backgroundId) ?? backgroundPresets[0];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {settings.customBackgroundUri ? (
        <Image
          source={{ uri: settings.customBackgroundUri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          blurRadius={settings.backgroundBlur}
        />
      ) : (
        <PresetGradient preset={preset} width={width} height={height} />
      )}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: veil }]} />
    </View>
  );
}
