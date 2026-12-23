import { View } from 'react-native';

import { Spinner } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { useTileContentScale } from '@/components/tileScale';
import { usePalette } from '@/state/theme';
import { useEntity, useIsPending } from '@/ha/HomeAssistantProvider';

export function lockLabel(state: string | undefined, pending: boolean) {
  if (state === 'locking' || state === 'unlocking' || pending) return state === 'unlocking' ? 'Unlocking…' : state === 'locking' ? 'Locking…' : 'Working…';
  return { locked: 'Locked', unlocked: 'Unlocked', jammed: 'Jammed', open: 'Open' }[state ?? ''] ?? state ?? 'Unavailable';
}

/**
 * The lock's picture: a round badge with a padlock. The tile, row or cell around it is the
 * button. Locked is plain (nothing to do); only an unlocked (orange) or jammed (red) lock gets
 * color, so it stands out.
 */
export function LockBadge({ entityId, size = 46 }: { entityId: string; size?: number }) {
  const state = useEntity(entityId)?.state;
  const pending = useIsPending(entityId);
  const locked = state === 'locked';
  const busy = pending || state === 'locking' || state === 'unlocking';
  const k = useTileContentScale();
  const s = size * k;
  const p = usePalette();
  const tint = locked ? p.bubbleIdle : state === 'jammed' ? '#d70015' : '#c45c00';
  const fg = locked ? p.icon : '#fff';

  const face = {
    width: s,
    height: s,
    borderRadius: s / 2,
    backgroundColor: tint,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: Math.max(3, s * 0.07),
    borderColor: locked ? p.border : state === 'jammed' ? 'rgba(255,69,58,0.45)' : 'rgba(255,159,10,0.45)',
  };
  const glyph = busy ? (
    <Spinner color={fg} />
  ) : (
    <View pointerEvents="none">
      {/* sized against the raw size: Icon applies the tile scale itself */}
      <Icon name={locked ? 'lock' : 'unlock'} size={size * 0.46} color={fg} strokeWidth={2.1} />
    </View>
  );

  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={face}>
      {glyph}
    </View>
  );
}
