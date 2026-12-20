import { useEffect } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Glass } from '@/components/Glass';
import { Icon } from '@/components/Icon';
import { T } from '@/components/controls';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { setChosenPerson } from './active';
import { Avatar } from './Avatar';
import type { HouseholdPerson } from './household';
import { useHousehold } from './PersonThemeEngine';

/** Who the hub is showing, from everyone in the home (null until anyone is known). */
export function useHubPerson(): { people: HouseholdPerson[]; current: HouseholdPerson | null } {
  const people = useHousehold();
  const { activePersonId } = useSettings();
  return { people, current: people.find((x) => x.id === activePersonId) ?? null };
}

/** The top-right button on the home hub: who it's showing, opens the person menu. */
export function PersonSwitcherButton({ open, onPress }: { open: boolean; onPress: () => void }) {
  const p = usePalette();
  const { current } = useHubPerson();
  const name = current?.name ?? 'Choose who';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Showing ${current?.name ?? 'the hub'}. Switch person`}
      accessibilityState={{ expanded: open }}
      aria-expanded={open}
      hitSlop={4}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 48,
        paddingLeft: 4,
        paddingRight: 12,
        borderRadius: 24,
        backgroundColor: pressed || open ? p.surfaceStrong : p.surfaceSoft,
      })}>
      <Avatar name={current?.name ?? '?'} picture={current?.picture} size={40} />
      <T v="body" numberOfLines={1} style={{ maxWidth: 160, fontWeight: '600' }}>
        {name}
      </T>
      <Icon name={open ? 'chevronUp' : 'chevronDown'} size={18} color={p.textDim} />
    </Pressable>
  );
}

/**
 * The person menu under the switcher: everyone in the home; picking someone shows their look and
 * Home dashboard until the hub sleeps. Rendered over the whole page (not a native Modal, so its
 * glass still blurs the background); a tap outside, Back or Escape closes it.
 */
export function PersonMenu({ top, right, onClose }: { top: number; right: number; onClose: () => void }) {
  const p = usePalette();
  const { raw } = useSettings();
  const { people, current } = useHubPerson();

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    if (Platform.OS !== 'web' || typeof document === 'undefined') return () => sub.remove();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      sub.remove();
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const pick = (id: string) => {
    // the hub's own person is the default; anyone else stays until the screen sleeps
    setChosenPerson(id === raw.accountPersonId ? null : id);
    onClose();
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close the person menu" accessibilityRole="button" />
      <Glass radius={22} style={{ position: 'absolute', top, right, width: 280, padding: 8 }}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Who is using the hub">
          <T v="caption" style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
            Who&apos;s here?
          </T>
          {people.length === 0 && (
            <T v="caption" style={{ padding: 10 }}>
              Nobody yet. People appear once they sign in, or as people with a user in Home Assistant.
            </T>
          )}
          {people.map((x) => {
            const on = current?.id === x.id;
            return (
              <Pressable
                key={x.id}
                onPress={() => pick(x.id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                aria-checked={on}
                accessibilityLabel={x.id === raw.accountPersonId ? `${x.name}, the hub's own` : x.name}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  minHeight: 52,
                  paddingHorizontal: 10,
                  borderRadius: 16,
                  backgroundColor: pressed ? p.surfaceStrong : on ? p.surfaceSoft : 'transparent',
                })}>
                <Avatar name={x.name} picture={x.picture} size={36} />
                <View style={{ flex: 1 }}>
                  <T v="body" numberOfLines={1}>
                    {x.name}
                  </T>
                  {x.id === raw.accountPersonId && <T v="caption">Signed in on this hub</T>}
                </View>
                {on && <Icon name="check" size={20} color={colors.blue} />}
              </Pressable>
            );
          })}
        </View>
      </Glass>
    </View>
  );
}
