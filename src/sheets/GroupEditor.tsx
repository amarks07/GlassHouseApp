import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { Button, IconButton, Segmented, T } from '@/components/controls';
import { Icon, type IconName } from '@/components/Icon';
import { nameOf } from '@/ha/format';
import { useAllEntities } from '@/ha/HomeAssistantProvider';
import type { GroupButton, GroupButtonAction } from '@/state/dashboards';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { defaultButtonIcon } from '@/widgets/GroupTile';
import { BUTTON_DOMAINS, parseServiceData } from '@/widgets/groupActions';
import { EntityPicker, useInputStyle } from './EntityPicker';

const BUTTON_COLORS = [undefined, '#ffb340', '#3b82f6', '#34c759', '#ff453a', '#bf5af2', '#ff9f0a', '#64d2ff'];
const BUTTON_ICONS: IconName[] = ['bulb', 'lamp', 'power', 'zap', 'fan', 'film', 'flow', 'sun', 'moon', 'home', 'sofa', 'tv', 'play', 'lock', 'garage', 'blinds', 'thermo', 'snow', 'robot', 'cam', 'bell', 'external'];

const newId = () => `b${Math.random().toString(36).slice(2, 9)}`;

function describe(b: GroupButton, name: (id: string) => string) {
  if (b.action === 'panel') return b.path ? `Opens ${b.path}` : 'Opens a panel';
  if (b.action === 'service') return [b.service || 'No service set', b.entityId && name(b.entityId)].filter(Boolean).join(' · ');
  return b.entityId ? `${name(b.entityId)}` : 'No entity chosen';
}

function ButtonForm({ initial, onSave, onCancel }: { initial: GroupButton; onSave: (b: GroupButton) => void; onCancel: () => void }) {
  const p = usePalette();
  const inputStyle = useInputStyle();
  const [b, setB] = useState<GroupButton>(initial);
  const set = (patch: Partial<GroupButton>) => setB((prev) => ({ ...prev, ...patch }));
  const data = parseServiceData(b.data);
  const serviceOk = /^[a-z_]+\.[a-z0-9_]+$/.test((b.service ?? '').trim());
  const valid = b.action === 'entity' ? !!b.entityId : b.action === 'service' ? serviceOk && data.ok : !!b.path?.trim();

  return (
    <View style={{ gap: 12, padding: 14, borderRadius: 18, backgroundColor: p.surfaceSoft, borderWidth: 1, borderColor: p.border }}>
      <Segmented<GroupButtonAction>
        value={b.action}
        onChange={(action) => set({ action })}
        options={[
          { value: 'entity', label: 'Device / scene' },
          { value: 'service', label: 'Service' },
          { value: 'panel', label: 'Panel' },
        ]}
      />
      {b.action === 'entity' && (
        <>
          <T v="caption">Tap toggles it. Scenes and scripts run, buttons press. Unlocking and opening need a press-and-hold.</T>
          <EntityPicker domains={BUTTON_DOMAINS} value={b.entityId ? [b.entityId] : []} onChange={(ids) => set({ entityId: ids[0] })} maxHeight={200} />
        </>
      )}
      {b.action === 'service' && (
        <>
          <TextInput
            value={b.service ?? ''}
            onChangeText={(t) => set({ service: t })}
            placeholder="Service, e.g. light.turn_on"
            placeholderTextColor={p.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
            style={inputStyle}
          />
          <TextInput
            value={b.data ?? ''}
            onChangeText={(t) => set({ data: t })}
            placeholder='Data (optional), e.g. {"brightness_pct": 40}'
            placeholderTextColor={p.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
            multiline
            style={[inputStyle, { minHeight: 64, paddingTop: 12, textAlignVertical: 'top' }]}
          />
          {!data.ok && <T v="caption" style={{ color: colors.red }}>{data.error}</T>}
          <T v="caption">Target entity (optional) — it&apos;s also used to show on/off.</T>
          <EntityPicker domains={BUTTON_DOMAINS} value={b.entityId ? [b.entityId] : []} onChange={(ids) => set({ entityId: ids[0] === b.entityId ? undefined : ids[0] })} maxHeight={160} />
        </>
      )}
      {b.action === 'panel' && (
        <TextInput
          value={b.path ?? ''}
          onChangeText={(t) => set({ path: t })}
          placeholder="Panel path, add-on ingress path or URL (e.g. /frigate)"
          placeholderTextColor={p.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          style={inputStyle}
        />
      )}
      <TextInput value={b.label ?? ''} onChangeText={(t) => set({ label: t })} placeholder="Label (defaults to the entity's name)" placeholderTextColor={p.placeholder} style={inputStyle} />
      <T v="section">Icon</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Pressable
          onPress={() => set({ icon: undefined })}
          style={{ height: 40, paddingHorizontal: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: !b.icon ? p.selected : p.surface }}>
          <T v="label" style={{ color: !b.icon ? p.onSelected : p.text }}>Auto</T>
        </Pressable>
        {BUTTON_ICONS.map((i) => (
          <Pressable
            key={i}
            accessibilityLabel={i}
            onPress={() => set({ icon: i })}
            style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: b.icon === i ? p.selected : p.surface }}>
            <Icon name={i} size={19} color={b.icon === i ? p.onSelected : p.icon} />
          </Pressable>
        ))}
      </View>
      <T v="section">Color when on</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {BUTTON_COLORS.map((c) => (
          <Pressable
            key={c ?? 'default'}
            accessibilityLabel={c ?? 'Default'}
            onPress={() => set({ color: c })}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: c ?? p.selected,
              borderWidth: 3,
              borderColor: b.color === c ? p.text : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            {!c && <T v="caption" style={{ color: p.onSelected, fontSize: 10 }}>Auto</T>}
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button label="Save button" kind="primary" icon="check" disabled={!valid} onPress={() => onSave(b)} />
        <Button label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}

/** Edit the buttons of a widget group: add, edit, reorder, remove. */
export function GroupEditor({ value, onChange, capacity }: { value: GroupButton[]; onChange: (buttons: GroupButton[]) => void; capacity?: number }) {
  const p = usePalette();
  const all = useAllEntities();
  const [editing, setEditing] = useState<string | null>(null);
  const name = (id: string) => nameOf(all[id], id);
  const move = (i: number, d: number) => {
    const next = [...value];
    const [b] = next.splice(i, 1);
    next.splice(i + d, 0, b);
    onChange(next);
  };
  const save = (b: GroupButton) => {
    onChange(value.some((x) => x.id === b.id) ? value.map((x) => (x.id === b.id ? b : x)) : [...value, b]);
    setEditing(null);
  };

  return (
    <View style={{ gap: 8 }}>
      {value.map((b, i) =>
        editing === b.id ? (
          <ButtonForm key={b.id} initial={b} onSave={save} onCancel={() => setEditing(null)} />
        ) : (
          <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, backgroundColor: p.surface, opacity: capacity !== undefined && i >= capacity ? 0.55 : 1 }}>
            <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: b.color ?? p.bubbleIdle }}>
              <Icon name={defaultButtonIcon(b, all[b.entityId ?? '']?.state)} size={17} color={b.color ? '#fff' : p.icon} />
            </View>
            <Pressable style={{ flex: 1 }} onPress={() => setEditing(b.id)} accessibilityLabel={`Edit ${b.label || 'button'}`}>
              <T v="body" numberOfLines={1}>{b.label?.trim() || (b.entityId ? name(b.entityId) : 'Button')}</T>
              <T v="caption" numberOfLines={1}>{describe(b, name)}</T>
            </Pressable>
            <IconButton icon="chevronUp" size={34} onPress={i > 0 ? () => move(i, -1) : undefined} accessibilityLabel="Move up" />
            <IconButton icon="chevronDown" size={34} onPress={i < value.length - 1 ? () => move(i, 1) : undefined} accessibilityLabel="Move down" />
            <IconButton icon="trash" size={34} onPress={() => onChange(value.filter((x) => x.id !== b.id))} accessibilityLabel="Remove button" />
          </View>
        ),
      )}
      {capacity !== undefined && value.length > capacity && (
        <T v="caption">{value.length - capacity} faded button{value.length - capacity === 1 ? '' : 's'} won&apos;t fit at this tile size. Make the tile bigger to show them.</T>
      )}
      {editing === 'new' ? (
        <ButtonForm initial={{ id: newId(), action: 'entity' }} onSave={save} onCancel={() => setEditing(null)} />
      ) : (
        <Button label="Add button" icon="plus" onPress={() => setEditing('new')} style={{ alignSelf: 'flex-start' }} />
      )}
    </View>
  );
}
