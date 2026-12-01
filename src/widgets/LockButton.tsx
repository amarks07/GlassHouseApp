import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Spinner, useHaptic } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { useTileContentScale } from '@/components/tileScale';
import { nameOf } from '@/ha/format';
import { useEntity, useHass, useIsPending } from '@/ha/HomeAssistantProvider';

export function lockLabel(state: string | undefined, pending: boolean) {
  if (state === 'locking' || state === 'unlocking' || pending) return state === 'unlocking' ? 'Unlocking…' : state === 'locking' ? 'Locking…' : 'Working…';
  return { locked: 'Locked', unlocked: 'Unlocked', jammed: 'Jammed', open: 'Open' }[state ?? ''] ?? state ?? 'Unavailable';
}

/**
 * The lock itself as a round button: tap to lock, press and hold to unlock (so it
 * can't be unlocked by an accidental brush). Green when locked, orange when not.
 */
export function LockButton({ entityId, size = 46, onHint }: { entityId: string; size?: number; onHint?: (hint: string | null) => void }) {
  const e = useEntity(entityId);
  const pending = useIsPending(entityId);
  const { callService } = useHass();
  const haptic = useHaptic();
  const k = useTileContentScale();
  const [pressing, setPressing] = useState(false);
  const state = e?.state;
  const locked = state === 'locked';
  const busy = pending || state === 'locking' || state === 'unlocking';
  const s = size * k;
  const tint = locked ? '#248a3d' : state === 'jammed' ? '#d70015' : '#c45c00';
  const name = nameOf(e, entityId);

  const run = (svc: 'lock' | 'unlock') => {
    haptic('medium');
    callService('lock', svc, { entity_id: entityId });
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${lockLabel(state, pending).toLowerCase()}`}
      accessibilityHint={locked ? 'Press and hold to unlock' : 'Double tap to lock'}
      accessibilityState={{ busy, disabled: !e }}
      disabled={!e || busy}
      hitSlop={Math.max(4, (48 - s) / 2)}
      delayLongPress={550}
      onPressIn={() => setPressing(true)}
      onPressOut={() => setPressing(false)}
      onPress={() => {
        if (locked) {
          haptic('light');
          onHint?.('Hold to unlock');
          setTimeout(() => onHint?.(null), 1500);
        } else run('lock');
      }}
      onLongPress={locked ? () => run('unlock') : undefined}
      style={{
        width: s,
        height: s,
        borderRadius: s / 2,
        backgroundColor: tint,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ scale: pressing ? 0.92 : 1 }],
        borderWidth: Math.max(3, s * 0.07),
        borderColor: locked ? 'rgba(52,199,89,0.45)' : 'rgba(255,159,10,0.45)',
      }}>
      {busy ? (
        <Spinner color="#fff" />
      ) : (
        <View pointerEvents="none">
          {/* sized against the raw size: Icon applies the tile scale itself */}
          <Icon name={locked ? 'lock' : 'unlock'} size={size * 0.46} color="#fff" strokeWidth={2.1} />
        </View>
      )}
    </Pressable>
  );
}
