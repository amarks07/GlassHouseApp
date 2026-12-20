import type { HassEntity } from 'home-assistant-js-websocket';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Bubble, Button, T, Toggle } from '@/components/controls';
import type { IconName } from '@/components/Icon';
import { domainOf, nameOf, relativeTime } from '@/ha/format';
import { useEntities, useEntity, useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { isOutlet, powerSensorFor, wattsText } from '@/ha/roomDevices';
import { usePalette } from '@/state/theme';
import { canSchedulePower } from '@/automation/schedules';
import { openDeviceMenu, useSheets } from '@/sheets/context';
import { colors } from '@/theme';
import { lockLabel, UNLOCK_HOLD_MS, useLockAction } from './LockButton';
import { styles, TilePlaceholder, TileShell, useTileStatus, type WidgetProps } from './TileShell';

export const BUTTON_LIST_DOMAINS = ['lock', 'cover', 'switch', 'light', 'fan', 'input_boolean', 'scene', 'script', 'button', 'input_button'];

const ICON: Record<string, IconName> = {
  lock: 'lock', cover: 'garage', switch: 'power', light: 'bulb', fan: 'fan', input_boolean: 'power', scene: 'film', script: 'zap', button: 'zap', input_button: 'zap',
};

/** what needs a look: an unlocked lock, an open garage — those get color, everything else stays calm */
function needsAttention(e: HassEntity) {
  const d = domainOf(e.entity_id);
  return (d === 'lock' && e.state !== 'locked') || (d === 'cover' && e.state !== 'closed');
}

function stateText(e: HassEntity, pending: boolean, power?: HassEntity) {
  const d = domainOf(e.entity_id);
  if (isOutlet(e.entity_id, e.attributes)) return `${e.state === 'on' ? 'On' : e.state === 'off' ? 'Off' : e.state === 'unavailable' ? 'Offline' : e.state}${wattsText(e.state === 'on', power)}`;
  if (d === 'lock') return `${lockLabel(e.state, pending)}${e.state === 'unlocked' ? ` · ${relativeTime(e.last_changed)}` : ''}`;
  if (d === 'cover') return { closed: 'Closed', open: 'Open', opening: 'Opening…', closing: 'Closing…', unknown: 'Position unknown', unavailable: 'Offline' }[e.state] ?? e.state;
  if (d === 'scene' || d === 'script' || d === 'button' || d === 'input_button') return d === 'scene' ? 'Scene' : 'Run';
  return e.state === 'on' ? 'On' : e.state === 'off' ? 'Off' : e.state;
}

/** "Lock" / "Unlock" as a text pill: tap locks; unlocking needs a press and hold */
function LockPill({ entityId, name, onHint }: { entityId: string; name: string; onHint: (h: string | null) => void }) {
  const action = useLockAction(entityId, onHint);
  return (
    <Button
      label={action.locked ? 'Unlock' : 'Lock'}
      scale={0.85}
      loading={action.busy}
      onPress={action.press}
      onLongPress={action.locked ? action.longPress : undefined}
      delayLongPress={UNLOCK_HOLD_MS}
      accessibilityLabel={`${action.locked ? 'Unlock' : 'Lock'} ${name}`}
      accessibilityHint={action.hint}
    />
  );
}

function Row({ entity, first }: { entity: HassEntity; first: boolean }) {
  const { callService } = useHass();
  const [hint, setHint] = useState<string | null>(null);
  const p = usePalette();
  const pending = useIsPending(entity.entity_id);
  const d = domainOf(entity.entity_id);
  const name = nameOf(entity);
  const attention = needsAttention(entity);
  const id = entity.entity_id;
  const sheets = useSheets();
  const hasMenu = canSchedulePower(id);
  const outlet = isOutlet(id, entity.attributes);
  const { store } = useHass();
  const power = useEntity(outlet ? powerSensorFor(id, store.entityDevice, (s) => store.get(s)?.attributes.device_class) : undefined);

  // the action on the right, like the Security tab's lock rows
  const action =
    d === 'lock' ? (
      <LockPill entityId={id} name={name} onHint={setHint} />
    ) : d === 'cover' ? (
      <Button
        label={entity.state === 'closed' ? 'Open' : 'Close'}
        scale={0.85}
        onPress={() => callService('cover', entity.state === 'closed' ? 'open_cover' : 'close_cover', { entity_id: id })}
      />
    ) : d === 'scene' || d === 'script' || d === 'button' || d === 'input_button' ? (
      <Button
        label="Run"
        scale={0.85}
        onPress={() =>
          d === 'scene'
            ? callService('scene', 'turn_on', { entity_id: id })
            : d === 'script'
              ? callService('script', 'turn_on', { entity_id: id })
              : callService(d, 'press', { entity_id: id })
        }
      />
    ) : (
      <Toggle label={name} value={entity.state === 'on'} scale={0.85} onChange={(v) => callService(d, v ? 'turn_on' : 'turn_off', { entity_id: id })} />
    );

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, borderTopWidth: first ? 0 : 1, borderTopColor: p.divider }}>
      <Bubble size={32} icon={d === 'lock' && entity.state !== 'locked' ? 'unlock' : outlet ? 'plug' : ICON[d] ?? 'grid'} loading={pending} />
      <Pressable
        disabled={!hasMenu}
        onPress={hasMenu ? () => openDeviceMenu(sheets, id) : undefined}
        accessibilityRole={hasMenu ? 'button' : undefined}
        accessibilityHint={hasMenu ? 'Opens its controls and automations' : undefined}
        style={{ flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' }}>
        <T v="body" numberOfLines={1}>{name}</T>
        <T v="caption" numberOfLines={1} style={attention ? { color: colors.orange, fontWeight: '600' } : undefined}>
          {hint ?? stateText(entity, pending, power)}
        </T>
      </Pressable>
      {action}
    </View>
  );
}

/**
 * A vertical list of controls — locks, garage doors, switches, scenes — each a row with its
 * name and state on the left and its button on the right, like the Security tab's locks.
 */
export function ButtonListTile({ config, w, h, height, editing }: WidgetProps) {
  const ids = config.entityIds ?? [];
  const entities = useEntities(ids);
  const status = useTileStatus(ids);
  const title = config.title ?? 'Controls';
  if (status !== 'ok') return <TilePlaceholder status={status} title={title} editing={editing} w={w} h={h} />;
  const present = entities.filter((e): e is HassEntity => !!e);
  const attention = present.filter(needsAttention).length;
  const fits = Math.max(1, Math.floor((height - 64) / 53));
  const shown = present.slice(0, fits);
  return (
    <TileShell editing={editing}>
      <View style={[styles.between, { marginBottom: 4 }]}>
        <T v="body" numberOfLines={1} style={{ flex: 1 }}>{title}</T>
        {attention > 0 ? (
          <T v="caption" style={{ color: colors.orange, fontWeight: '600' }}>{attention} need{attention === 1 ? 's' : ''} a look</T>
        ) : (
          <T v="caption">All set</T>
        )}
      </View>
      {shown.map((e, i) => (
        <Row key={e.entity_id} entity={e} first={i === 0} />
      ))}
      {present.length > shown.length && <T v="caption" style={{ marginTop: 4 }}>+{present.length - shown.length} more — make the tile taller to see them</T>}
    </TileShell>
  );
}
