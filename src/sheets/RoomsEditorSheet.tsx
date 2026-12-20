import type { HassEntity } from 'home-assistant-js-websocket';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { Button, Chip, IconButton, T, Toggle } from '@/components/controls';
import { useConfirm } from '@/components/Confirm';
import { Icon, type IconName } from '@/components/Icon';
import { Presence } from '@/components/Presence';
import { domainOf, nameOf } from '@/ha/format';
import { useAllEntities, useAreas, useHass } from '@/ha/HomeAssistantProvider';
import { useRoomEditor } from '@/ha/rooms';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { useInputStyle } from './EntityPicker';

const DEVICE_DOMAINS = ['light', 'switch', 'fan', 'climate', 'lock', 'cover', 'camera', 'media_player', 'vacuum', 'humidifier', 'water_heater', 'alarm_control_panel'];
const SENSOR_DOMAINS = ['sensor', 'binary_sensor'];
const ICONS: Record<string, IconName> = {
  light: 'bulb', switch: 'power', fan: 'fan', climate: 'thermo', lock: 'lock', cover: 'garage', camera: 'cam', media_player: 'tv',
  vacuum: 'robot', sensor: 'zap', binary_sensor: 'shield', alarm_control_panel: 'shield',
};
const NONE = '__none__';

/**
 * Organize which devices are in which room — creates, renames and deletes Home Assistant
 * areas and moves devices between them, so nobody needs the Home Assistant settings.
 */
export function RoomsEditorSheet({ onClose }: { onClose: () => void }) {
  const confirm = useConfirm();
  const p = usePalette();
  const input = useInputStyle();
  const { isPhone } = useLayoutMetrics();
  const { status } = useHass();
  const entities = useAllEntities();
  const { areas, entityAreas } = useAreas();
  const edit = useRoomEditor();
  const [sensors, setSensors] = useState(false);
  const [newName, setNewName] = useState('');
  const [moving, setMoving] = useState<string | null>(null);
  const [onlyThis, setOnlyThis] = useState(false);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [filter, setFilter] = useState<string>('all');

  const domains = sensors ? [...DEVICE_DOMAINS, ...SENSOR_DOMAINS] : DEVICE_DOMAINS;
  const groups = useMemo(() => {
    const list = Object.values(entities).filter((e) => domains.includes(domainOf(e.entity_id)) && !Array.isArray(e.attributes.entity_id));
    const by = new Map<string, HassEntity[]>();
    for (const e of list) {
      const a = entityAreas[e.entity_id] ?? NONE;
      by.set(a, [...(by.get(a) ?? []), e]);
    }
    by.forEach((v) => v.sort((a, b) => nameOf(a).localeCompare(nameOf(b))));
    return [{ area_id: NONE, name: 'Not in a room' }, ...areas].map((a) => ({ ...a, items: by.get(a.area_id) ?? [] }));
    // domains is derived from `sensors`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entities, entityAreas, areas, sensors]);

  const shown = groups.filter((g) => (filter === 'all' ? g.area_id !== NONE || g.items.length > 0 : g.area_id === filter));

  const row = (e: HassEntity) => {
    const id = e.entity_id;
    const open = moving === id;
    const siblings = edit.siblingsOf(id);
    const here = entityAreas[id] ?? NONE;
    return (
      <View style={{ borderRadius: 16, backgroundColor: open ? p.surfaceStrong : 'transparent', paddingHorizontal: 10, paddingVertical: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
          <Icon name={ICONS[domainOf(id)] ?? 'grid'} size={18} color={p.iconDim} />
          <View style={{ flex: 1 }}>
            <T v="body" numberOfLines={1}>{nameOf(e)}</T>
            <T v="caption" numberOfLines={1}>{id}</T>
          </View>
          <Button
            label={open ? 'Cancel' : 'Move'}
            scale={0.85}
            onPress={() => {
              setMoving(open ? null : id);
              setOnlyThis(false);
            }}
          />
        </View>
        {open && (
          <View style={{ gap: 10, paddingVertical: 8 }}>
            <T v="section">Move to</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {[...areas, { area_id: NONE, name: 'No room' }].map((a) => (
                <Chip
                  key={a.area_id}
                  label={a.name}
                  active={a.area_id === here}
                  onPress={async () => {
                    if (a.area_id === here) return;
                    if (await edit.move(id, a.area_id === NONE ? null : a.area_id, onlyThis)) setMoving(null);
                  }}
                />
              ))}
            </View>
            {siblings.length > 0 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <T v="caption" style={{ flex: 1 }}>
                  {onlyThis
                    ? 'Only this item moves; the rest of its device stays put.'
                    : `Moves the whole device: ${siblings.length} related item${siblings.length === 1 ? '' : 's'} (${siblings
                        .slice(0, 3)
                        .map((s) => nameOf(entities[s], s))
                        .join(', ')}${siblings.length > 3 ? '…' : ''}) go too.`}
                </T>
                <Toggle label="Move only this item" value={onlyThis} onChange={setOnlyThis} scale={0.85} />
              </View>
            )}
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T v="title">Organize rooms</T>
          <T v="caption">
            {status === 'demo'
              ? 'Demo mode: changes stay in the app.'
              : 'Changes are saved to Home Assistant’s areas, so every dashboard and automation sees them. Needs an administrator token.'}
          </T>
        </View>
        <IconButton icon="x" size={44} onPress={onClose} accessibilityLabel="Close" />
      </View>

      <View style={{ flexDirection: isPhone ? 'column' : 'row', gap: 10 }}>
        <TextInput value={newName} onChangeText={setNewName} placeholder="New room name" accessibilityLabel="New room name" style={[input, { flex: 1 }]} onSubmitEditing={() => newName.trim() && edit.createRoom(newName.trim()).then((ok) => ok && setNewName(''))} />
        <Button label="Add room" icon="plus" kind="primary" disabled={!newName.trim()} loading={edit.busy} onPress={async () => (await edit.createRoom(newName.trim())) && setNewName('')} />
      </View>
      {edit.error && (
        <T v="caption" style={{ color: colors.red }} accessibilityLiveRegion="polite">
          {edit.error}
        </T>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Chip label="All rooms" active={filter === 'all'} onPress={() => setFilter('all')} />
        {groups.map((g) => (
          <Chip key={g.area_id} label={`${g.name} · ${g.items.length}`} active={filter === g.area_id} onPress={() => setFilter(g.area_id)} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <T v="body" style={{ flex: 1 }}>Include sensors</T>
        <Toggle label="Include sensors" value={sensors} onChange={setSensors} />
      </View>

      <Presence items={shown} keyOf={(g) => g.area_id} itemStyle={{ marginBottom: 14 }}>
        {(g) => (
          <View style={{ borderRadius: 22, backgroundColor: p.surfaceSoft, padding: 12, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 6, minHeight: 44 }}>
              {renaming?.id === g.area_id ? (
                <>
                  <TextInput
                    value={renaming.name}
                    onChangeText={(name) => setRenaming({ id: g.area_id, name })}
                    autoFocus
                    accessibilityLabel={`New name for ${g.name}`}
                    style={[input, { flex: 1 }]}
                  />
                  <Button label="Save" kind="primary" scale={0.85} onPress={async () => (await edit.renameRoom(g.area_id, renaming.name.trim() || g.name)) && setRenaming(null)} />
                  <Button label="Cancel" scale={0.85} onPress={() => setRenaming(null)} />
                </>
              ) : (
                <>
                  <T v="heading" style={{ flex: 1 }} accessibilityRole="header">
                    {g.name} <T v="caption">{g.items.length}</T>
                  </T>
                  {g.area_id !== NONE && (
                    <>
                      <IconButton icon="pencil" size={40} onPress={() => setRenaming({ id: g.area_id, name: g.name })} accessibilityLabel={`Rename ${g.name}`} />
                      <IconButton icon="trash" size={40} onPress={async () => {
                        if (await confirm({ title: `Delete the room "${g.name}"?`, message: 'It\'s deleted from Home Assistant. Its devices aren\'t deleted — they move to Not in a room.', confirmLabel: 'Delete room' })) edit.deleteRoom(g.area_id);
                      }} accessibilityLabel={`Delete ${g.name}`} accessibilityHint="Its devices move to Not in a room" />
                    </>
                  )}
                </>
              )}
            </View>
            {g.items.length === 0 && <T v="caption" style={{ paddingHorizontal: 6, paddingBottom: 6 }}>Nothing here yet. Use Move on a device to put it in this room.</T>}
            <Presence items={g.items} keyOf={(e) => e.entity_id}>
              {(e) => row(e)}
            </Presence>
          </View>
        )}
      </Presence>
      <Pressable onPress={onClose} accessibilityRole="button" style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center' }}>
        <T v="label" style={{ color: colors.blue }}>Done</T>
      </Pressable>
    </View>
  );
}
