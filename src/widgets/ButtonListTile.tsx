import type { HassEntity } from 'home-assistant-js-websocket';
import { Pressable, View } from 'react-native';

import { Bubble, Button, T, Toggle } from '@/components/controls';
import { HOLD_MS, HoldAction } from '@/components/holdAction';
import type { IconName } from '@/components/Icon';
import { domainOf, nameOf, relativeTime } from '@/ha/format';
import { useEntities, useEntity, useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { isOutlet, powerSensorFor, wattsText } from '@/ha/roomDevices';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { coverWillOpen } from './groupActions';
import { lockLabel } from './LockButton';
import { styles, TilePlaceholder, TileShell, useTileStatus, type WidgetProps } from './TileShell';
import { useDeviceControl } from './useDeviceControl';

export const BUTTON_LIST_DOMAINS = ['lock', 'cover', 'switch', 'light', 'fan', 'input_boolean', 'scene', 'script', 'button', 'input_button'];

/** run once, nothing to switch back */
const MOMENTARY = ['scene', 'script', 'button', 'input_button'];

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
  if (MOMENTARY.includes(d)) return d === 'scene' ? 'Scene' : 'Run';
  return e.state === 'on' ? 'On' : e.state === 'off' ? 'Off' : e.state;
}

function Row({ entity, first }: { entity: HassEntity; first: boolean }) {
  const p = usePalette();
  const pending = useIsPending(entity.entity_id);
  const d = domainOf(entity.entity_id);
  const name = nameOf(entity);
  const attention = needsAttention(entity);
  const id = entity.entity_id;
  const control = useDeviceControl(id);
  const outlet = isOutlet(id, entity.attributes);
  const { store } = useHass();
  const power = useEntity(outlet ? powerSensorFor(id, store.entityDevice, (s) => store.get(s)?.attributes.device_class) : undefined);

  // the action on the right, like the Security tab's lock rows; tapping the name does the same
  const verb = d === 'lock' ? (entity.state === 'locked' ? 'Unlock' : 'Lock') : d === 'cover' ? (coverWillOpen(entity.state) ? 'Open' : 'Close') : MOMENTARY.includes(d) ? 'Run' : undefined;
  const action = verb ? (
    <Button label={verb} scale={0.85} loading={control.busy} onPress={control.press} accessibilityLabel={`${verb} ${name}`} />
  ) : (
    <Toggle label={name} value={entity.state === 'on'} scale={0.85} onChange={control.press} />
  );

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, borderTopWidth: first ? 0 : 1, borderTopColor: p.divider }}>
      <Bubble size={32} icon={d === 'lock' && entity.state !== 'locked' ? 'unlock' : outlet ? 'plug' : ICON[d] ?? 'grid'} loading={pending} />
      <Pressable
        onPress={control.press}
        onLongPress={control.hold}
        delayLongPress={HOLD_MS}
        accessibilityRole="button"
        accessibilityHint={`${verb ? `Double tap to ${verb.toLowerCase()}` : 'Double tap to switch'}. Hold for details.`}
        style={{ flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' }}>
        <T v="body" numberOfLines={1}>{name}</T>
        <T v="caption" numberOfLines={1} style={attention ? { color: colors.orange, fontWeight: '600' } : undefined}>
          {stateText(entity, pending, power)}
        </T>
      </Pressable>
      <HoldAction.Provider value={control.hold}>{action}</HoldAction.Provider>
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
