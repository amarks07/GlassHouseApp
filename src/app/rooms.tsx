import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Bubble, IconButton, T } from '@/components/controls';
import { Enter } from '@/components/Enter';
import { Glass } from '@/components/Glass';
import { ClimateRow, CoverRow, Divider, LightRow, LockRow } from '@/components/rows';
import { PageTitle, Screen, SectionTitle } from '@/components/Screen';
import { domainOf, isOn, nameOf } from '@/ha/format';
import { useAllEntities, useAreas } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSheets } from '@/sheets/context';
import { colors } from '@/theme';
import { CameraFeed, FeedShade, LiveBadge } from '@/widgets/CameraFeed';

const SHOWN = ['light', 'climate', 'lock', 'cover', 'camera'];

function useRooms() {
  const entities = useAllEntities();
  const { areas, entityAreas } = useAreas();
  return useMemo(() => {
    return areas
      .map((a) => {
        const ents = Object.values(entities).filter(
          (e) => entityAreas[e.entity_id] === a.area_id && SHOWN.includes(domainOf(e.entity_id)),
        );
        const lights = ents.filter((e) => domainOf(e.entity_id) === 'light' && !Array.isArray(e.attributes.entity_id));
        return {
          ...a,
          entities: ents,
          lights,
          lightsOn: lights.filter(isOn).length,
          climate: ents.find((e) => domainOf(e.entity_id) === 'climate'),
        };
      })
      .filter((r) => r.entities.length > 0);
  }, [areas, entityAreas, entities]);
}

type Room = ReturnType<typeof useRooms>[number];

function RoomDetail({ room, onBack }: { room: Room; onBack?: () => void }) {
  const sheets = useSheets();
  const by = (d: string) => room.entities.filter((e) => domainOf(e.entity_id) === d && !Array.isArray(e.attributes.entity_id));
  const lightIds = room.lights.map((l) => l.entity_id);
  const cameras = by('camera');

  return (
    <View>
      <PageTitle
        title={room.name}
        subtitle={`${room.lightsOn} of ${room.lights.length} lights on${room.climate?.attributes.current_temperature !== undefined ? ` · ${room.climate.attributes.current_temperature}°` : ''}`}
        right={onBack ? <IconButton icon="chevronLeft" onPress={onBack} accessibilityLabel="Back to rooms" /> : undefined}
      />
      {room.lights.length > 0 && (
        <>
          <SectionTitle
            right={
              room.lights.length > 1 ? (
                <Pressable onPress={() => sheets.open({ kind: 'light', entityIds: lightIds, title: room.name })}>
                  <T v="caption" style={{ fontSize: 13, fontWeight: '600' }}>All lights ›</T>
                </Pressable>
              ) : undefined
            }>
            Lights
          </SectionTitle>
          <Glass style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
            {room.lights.map((l, i) => (
              <View key={l.entity_id}>
                {i > 0 && <Divider />}
                <LightRow entity={l} onPress={() => sheets.open({ kind: 'light', entityIds: lightIds, title: room.name, selected: l.entity_id })} />
              </View>
            ))}
          </Glass>
        </>
      )}
      {by('climate').length > 0 && (
        <>
          <SectionTitle>Climate</SectionTitle>
          <Glass style={{ paddingHorizontal: 16 }}>
            {by('climate').map((e) => <ClimateRow key={e.entity_id} entity={e} />)}
          </Glass>
        </>
      )}
      {(by('lock').length > 0 || by('cover').length > 0) && (
        <>
          <SectionTitle>Doors</SectionTitle>
          <Glass style={{ paddingHorizontal: 16 }}>
            {by('lock').map((e) => <LockRow key={e.entity_id} entity={e} />)}
            {by('cover').map((e) => <CoverRow key={e.entity_id} entity={e} />)}
          </Glass>
        </>
      )}
      {cameras.length > 0 && (
        <>
          <SectionTitle>Cameras</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {cameras.map((c) => (
              <Pressable
                key={c.entity_id}
                onPress={() => sheets.open({ kind: 'camera', entityId: c.entity_id })}
                style={{ flexBasis: '47%', flexGrow: 1, aspectRatio: 16 / 10, borderRadius: 20, overflow: 'hidden' }}>
                <CameraFeed entity={c} />
                <FeedShade />
                <LiveBadge />
                <T v="body" style={{ position: 'absolute', left: 14, bottom: 12 }}>{nameOf(c)}</T>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

function RoomCard({ room, active, onPress, grid, index = 0 }: { room: Room; active?: boolean; onPress: () => void; grid?: boolean; index?: number }) {
  const lights = room.lights.length ? `${room.lightsOn} of ${room.lights.length} lights on` : `${room.entities.length} devices`;
  return (
    <Enter index={index} style={grid ? { flexBasis: '47%', flexGrow: 1 } : undefined}>
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${room.name}, ${lights}`} accessibilityState={{ selected: !!active }}>
      <Glass active={active} radius={22} style={{ padding: 16, minHeight: 96, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T v="heading" dark={active} numberOfLines={1}>{room.name}</T>
          {room.lightsOn > 0 && <Bubble size={28} icon="bulb" color={colors.warm} iconColor={colors.warmIcon} />}
        </View>
        <T v="caption" dark={active}>
          {room.lights.length ? `${room.lightsOn} of ${room.lights.length} lights on` : `${room.entities.length} devices`}
          {room.climate?.attributes.current_temperature !== undefined ? ` · ${room.climate.attributes.current_temperature}°` : ''}
        </T>
      </Glass>
    </Pressable>
    </Enter>
  );
}

export default function RoomsScreen() {
  const rooms = useRooms();
  const { isPhone } = useLayoutMetrics();
  const [selected, setSelected] = useState<string | null>(null);
  const room = rooms.find((r) => r.area_id === selected);

  if (isPhone) {
    return (
      <Screen>
        {room ? (
          <RoomDetail room={room} onBack={() => setSelected(null)} />
        ) : (
          <>
            <PageTitle title="Rooms" subtitle={`${rooms.length} rooms`} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {rooms.map((r, i) => <RoomCard grid index={i} key={r.area_id} room={r} onPress={() => setSelected(r.area_id)} />)}
            </View>
          </>
        )}
      </Screen>
    );
  }

  const current = room ?? rooms[0];
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <View style={{ width: 300 }}>
        <Screen>
          <PageTitle title="Rooms" />
          <View style={{ gap: 10 }}>
            {rooms.map((r, i) => (
              <RoomCard index={i} key={r.area_id} room={r} active={r.area_id === current?.area_id} onPress={() => setSelected(r.area_id)} />
            ))}
          </View>
        </Screen>
      </View>
      <View style={{ flex: 1 }}>
        <Screen>{current ? <RoomDetail room={current} /> : <T v="caption">No rooms yet. Assign devices to areas in Home Assistant.</T>}</Screen>
      </View>
    </View>
  );
}
