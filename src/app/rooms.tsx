import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Bubble, IconButton, T } from '@/components/controls';
import { Enter } from '@/components/Enter';
import { Glass } from '@/components/Glass';
import { LightFaders } from '@/components/LightFaders';
import { CoverRow, LockRow } from '@/components/rows';
import { ClimateControls } from '@/climate/ClimateControls';
import { useOpenClimateSettings } from '@/sheets/ThermostatSheet';
import { climateStatus, hvacColor } from '@/widgets/climate';
import { PageTitle, Screen, SectionTitle } from '@/components/Screen';
import { isAccessoryEntity } from '@/ha/accessory';
import { domainOf, isOn, nameOf } from '@/ha/format';
import { cameraInfos } from '@/ha/cameras';
import { useAllEntities, useAreas, useHass } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSheets } from '@/sheets/context';
import { colors } from '@/theme';
import { CameraFeed, FeedShade, LiveBadge } from '@/widgets/CameraFeed';
import { oneTilePerCamera } from '@/widgets/cameraStreams';

const SHOWN = ['light', 'climate', 'lock', 'cover', 'camera'];

function useRooms() {
  const entities = useAllEntities();
  const { areas, entityAreas, entityCategory } = useAreas();
  return useMemo(() => {
    return areas
      .map((a) => {
        const ents = Object.values(entities).filter(
          (e) =>
            entityAreas[e.entity_id] === a.area_id &&
            SHOWN.includes(domainOf(e.entity_id)) &&
            // a camera's status LED and other device settings aren't room devices
            !isAccessoryEntity(e.entity_id, entityCategory[e.entity_id], e.attributes.friendly_name as string | undefined),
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
  }, [areas, entityAreas, entityCategory, entities]);
}

type Room = ReturnType<typeof useRooms>[number];

function RoomDetail({ room, onBack }: { room: Room; onBack?: () => void }) {
  const sheets = useSheets();
  const { isPhone } = useLayoutMetrics();
  const openClimateSettings = useOpenClimateSettings();
  const { store } = useHass();
  const by = (d: string) => room.entities.filter((e) => domainOf(e.entity_id) === d && !Array.isArray(e.attributes.entity_id));
  const lightIds = room.lights.map((l) => l.entity_id);
  // one feed per physical camera (Reolink also adds Clear and snapshot-only entities)
  const allCams = by('camera');
  const keep = oneTilePerCamera(allCams.map((c) => c.entity_id), cameraInfos(store.getAll(), store.entityDevice));
  const cameras = keep.map((id) => store.get(id)).filter((e): e is NonNullable<typeof e> => !!e);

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
          <Enter index={2}>
          <Glass style={{ padding: 12 }}>
            <LightFaders
              ids={lightIds}
              lights={room.lights}
              onSelect={(id) => sheets.open({ kind: 'light', entityIds: lightIds, title: room.name, selected: id })}
              selectHint={() => 'Opens color and brightness controls'}
              height={isPhone ? 190 : 230}
              stretch={!isPhone}
              bleed={12}
            />
          </Glass>
          </Enter>
        </>
      )}
      {by('climate').length > 0 && (
        <>
          <SectionTitle>Climate</SectionTitle>
          <Enter index={3}>
          <View style={{ gap: 12 }}>
            {by('climate').map((e) => (
              <Glass key={e.entity_id} style={{ padding: 16, gap: 16 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Bubble size={40} icon="thermo" color={hvacColor(e.state)} />
                  <View style={{ flex: 1 }}>
                    <T v="heading" numberOfLines={1}>{nameOf(e)}</T>
                    <T v="caption" numberOfLines={1}>{climateStatus(e)}</T>
                  </View>
                  <IconButton icon="settings" onPress={() => openClimateSettings(e.entity_id)} accessibilityLabel={`${nameOf(e)} settings`} accessibilityHint="Schedule and which options this thermostat shows" />
                </View>
                <ClimateControls entityId={e.entity_id} />
              </Glass>
            ))}
          </View>
          </Enter>
        </>
      )}
      {(by('lock').length > 0 || by('cover').length > 0) && (
        <>
          <SectionTitle>Doors</SectionTitle>
          <Enter index={4}>
          <Glass style={{ paddingHorizontal: 16 }}>
            {by('lock').map((e) => <LockRow key={e.entity_id} entity={e} />)}
            {by('cover').map((e) => <CoverRow key={e.entity_id} entity={e} />)}
          </Glass>
          </Enter>
        </>
      )}
      {cameras.length > 0 && (
        <>
          <SectionTitle>Cameras</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {cameras.map((c, i) => (
              <Enter key={c.entity_id} index={5 + i} style={{ flexBasis: '47%', flexGrow: 1 }}>
              <Pressable
                onPress={() => sheets.open({ kind: 'camera', entityId: c.entity_id })}
                accessibilityRole="button"
                accessibilityLabel={`${nameOf(c)} camera`}
                style={{ aspectRatio: 16 / 10, borderRadius: 20, overflow: 'hidden' }}>
                <CameraFeed entity={c} live="auto" />
                <FeedShade />
                <LiveBadge />
                <T v="body" style={{ position: 'absolute', left: 14, bottom: 12 }}>{nameOf(c)}</T>
              </Pressable>
              </Enter>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

function RoomCard({ room, active, onPress, grid, index = 0 }: { room: Room; active?: boolean; onPress: () => void; grid?: boolean; index?: number }) {
  return (
    <Enter index={index} style={grid ? { flexBasis: '47%', flexGrow: 1 } : undefined}>
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!active }}>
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
  const sheets = useSheets();
  const organize = <IconButton icon="pencil" onPress={() => sheets.open({ kind: 'rooms' })} accessibilityLabel="Organize rooms" accessibilityHint="Add rooms and move devices between them" />;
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
            <PageTitle title="Rooms" subtitle={`${rooms.length} rooms`} right={organize} />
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
          <PageTitle title="Rooms" right={organize} />
          <View style={{ gap: 10 }}>
            {rooms.map((r, i) => (
              <RoomCard index={i} key={r.area_id} room={r} active={r.area_id === current?.area_id} onPress={() => setSelected(r.area_id)} />
            ))}
          </View>
        </Screen>
      </View>
      <View style={{ flex: 1 }}>
        <Screen>{current ? <RoomDetail room={current} /> : <T v="caption">No rooms yet. Tap the pencil to add rooms and put devices in them.</T>}</Screen>
      </View>
    </View>
  );
}
