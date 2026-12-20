import type { HassEntity } from 'home-assistant-js-websocket';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { T } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { domainOf, nameOf } from '@/ha/format';
import { useAllEntities } from '@/ha/HomeAssistantProvider';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

export function EntityPicker({
  domains,
  match,
  value,
  onChange,
  multi,
  maxHeight = 320,
}: {
  domains: string[];
  /** narrows the list within `domains` */
  match?: (e: HassEntity) => boolean;
  value: string[];
  onChange: (ids: string[]) => void;
  multi?: boolean;
  maxHeight?: number;
}) {
  const all = useAllEntities();
  const p = usePalette();
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    return Object.values(all)
      .filter((e) => domains.includes(domainOf(e.entity_id)) && (!match || match(e)))
      .filter((e) => !query || e.entity_id.includes(query) || nameOf(e).toLowerCase().includes(query))
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
      .slice(0, 150);
  }, [all, domains, match, q]);

  const toggle = (id: string) => {
    if (!multi) return onChange([id]);
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  };

  return (
    <View style={{ gap: 8 }}>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Search entities…"
        placeholderTextColor={p.placeholder}
        style={[styles.input, { backgroundColor: p.input, color: p.text }]}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <ScrollView style={{ maxHeight }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        {list.length === 0 && <T v="caption">No matching entities.</T>}
        {list.map((e) => {
          const on = value.includes(e.entity_id);
          return (
            <Pressable key={e.entity_id} onPress={() => toggle(e.entity_id)} style={[styles.row, on && { backgroundColor: p.surface }]}>
              <View style={{ flex: 1 }}>
                <T v="body" numberOfLines={1}>{nameOf(e)}</T>
                <T v="caption" numberOfLines={1}>{e.entity_id}</T>
              </View>
              {on && <Icon name="check" size={20} color={colors.green} />}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Text-field style for the current light/dark palette. */
export function useInputStyle() {
  const p = usePalette();
  return { ...inputStyle, backgroundColor: p.input, color: p.text };
}

export const inputStyle = {
  // web renders TextInput as position:static, which would paint under the glass's absolute blur layers
  position: 'relative',
  minHeight: 44,
  borderRadius: 12,
  paddingHorizontal: 14,
  color: '#fff',
  fontSize: 15,
  backgroundColor: 'rgba(0,0,0,0.22)',
} as const;

const styles = StyleSheet.create({
  input: inputStyle,
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 12, borderRadius: 12 },
});
