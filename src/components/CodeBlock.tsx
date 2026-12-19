import { Share, Text, View } from 'react-native';

import { usePalette } from '@/state/theme';
import { Button } from './controls';

/** Selectable code (YAML, a script) with a Share button to send it somewhere to paste. */
export function CodeBlock({ text, label }: { text: string; label: string }) {
  const p = usePalette();
  return (
    <View style={{ gap: 8 }}>
      <View style={{ borderRadius: 14, backgroundColor: p.surfaceSoft, padding: 12 }}>
        <Text selectable style={{ fontFamily: 'monospace', fontSize: 12.5, lineHeight: 18, color: p.text }} accessibilityLabel={label}>
          {text}
        </Text>
      </View>
      <Button label={`Share ${label}`} icon="external" onPress={() => Share.share({ message: text, title: label }).catch(() => {})} />
    </View>
  );
}
