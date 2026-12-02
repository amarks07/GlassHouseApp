import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Spinner, useHaptic } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { useTileContentScale } from '@/components/tileScale';
import { nameOf } from '@/ha/format';
import { usePalette } from '@/state/theme';
import { useEntity, useHass, useIsPending } from '@/ha/HomeAssistantProvider';

export function lockLabel(state: string | undefined, pending: boolean) {
  if (state === 'locking' || state === 'unlocking' || pending) return state === 'unlocking' ? 'Unlocking…' : state === 'locking' ? 'Locking…' : 'Working…';
  return { locked: 'Locked', unlocked: 'Unlocked', jammed: 'Jammed', open: 'Open' }[state ?? ''] ?? state ?? 'Unavailable';
}

export const UNLOCK_HOLD_MS = 550;

/**
 * What tapping / holding a lock does: tap locks it; when it's already locked a tap only shows
 * "Hold to unlock", and press-and-hold unlocks — so a brush past the tablet can't open the door.
 * Shared by the round button and the whole lock tile.
 */
export function useLockAction(entityId: string | undefined, onHint?: (hint: string | null) => void) {
  const e = useEntity(entityId);
  const pending = useIsPending(entityId);
  const { callService } = useHass();
  const haptic = useHaptic();
  const state = e?.state;
  const locked = state === 'locked';
  const busy = pending || state === 'locking' || state === 'unlocking';
  const run = (svc: 'lock' | 'unlock') => {
    if (!entityId || busy) return;
    haptic('medium');
    callService('lock', svc, { entity_id: entityId });
  };
  return {
    e,
    state,
    locked,
    busy,
    pending,
    hint: locked ? 'Press and hold to unlock' : 'Double tap to lock',
    press: () => {
      if (!e || busy) return;
      if (locked) {
        haptic('light');
        onHint?.('Hold to unlock');
        setTimeout(() => onHint?.(null), 1500);
      } else run('lock');
    },
    longPress: () => {
      if (locked) run('unlock');
    },
  };
}

/**
 * The lock itself as a round button: tap to lock, press and hold to unlock (so it
 * can't be unlocked by an accidental brush). Locked is plain (nothing to do); only an
 * unlocked (orange) or jammed (red) lock gets color, so it stands out.
 */
export function LockButton({
  entityId,
  size = 46,
  onHint,
  insideTile,
}: {
  entityId: string;
  size?: number;
  onHint?: (hint: string | null) => void;
  /** the whole tile is the button: draw just the picture (no second control inside it) */
  insideTile?: boolean;
}) {
  const action = useLockAction(entityId, onHint);
  const { e, state, locked, busy, pending } = action;
  const k = useTileContentScale();
  const [pressing, setPressing] = useState(false);
  const s = size * k;
  const p = usePalette();
  const tint = locked ? p.bubbleIdle : state === 'jammed' ? '#d70015' : '#c45c00';
  const fg = locked ? p.icon : '#fff';
  const name = nameOf(e, entityId);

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

  // inside a lock tile the whole tile is the button, so this is just its picture
  if (insideTile) {
    return (
      <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={face}>
        {glyph}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${lockLabel(state, pending).toLowerCase()}`}
      accessibilityHint={action.hint}
      accessibilityState={{ busy, disabled: !e }}
      disabled={!e || busy}
      hitSlop={Math.max(4, (48 - s) / 2)}
      delayLongPress={UNLOCK_HOLD_MS}
      onPressIn={() => setPressing(true)}
      onPressOut={() => setPressing(false)}
      onPress={action.press}
      onLongPress={locked ? action.longPress : undefined}
      style={[face, { transform: [{ scale: pressing ? 0.92 : 1 }] }]}>
      {glyph}
    </Pressable>
  );
}
