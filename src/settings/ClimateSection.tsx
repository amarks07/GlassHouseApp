import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useClimatePrefs } from '@/climate/ClimateControls';
import { ClimateSchedule } from '@/climate/ClimateSchedule';
import { Chip, T, Toggle } from '@/components/controls';
import { Card, Row } from '@/components/SettingsKit';
import { domainOf, nameOf } from '@/ha/format';
import { useAllEntities } from '@/ha/HomeAssistantProvider';
import { useDashboards, type WidgetConfig } from '@/state/dashboards';
import { DEFAULT_CLIMATE_CONTROLS, fanModes, fanOptions, hvacLabel, hvacModes, presetModes } from '@/widgets/climate';

type Controls = NonNullable<WidgetConfig['climateControls']>;
const CONTROL_LABEL: Record<Controls[number], string> = { mode: 'Heating & cooling', fan: 'Fan', preset: 'Preset' };

/**
 * Settings → Thermostats: the schedule for each thermostat, which modes / fan speeds / presets
 * it offers anywhere in the app, and what each home-screen tile shows.
 */
export function ClimateSection() {
  const params = useLocalSearchParams<{ entity?: string }>();
  const all = useAllEntities();
  const thermostats = Object.values(all).filter((e) => domainOf(e.entity_id) === 'climate');
  const [picked, setPicked] = useState<string | undefined>(params.entity);
  const id = thermostats.some((t) => t.entity_id === picked) ? picked! : thermostats[0]?.entity_id;
  const e = id ? all[id] : undefined;
  const { prefs, set } = useClimatePrefs(id);
  const { active, updateWidget } = useDashboards();
  const tiles = Object.values(active.widgets).filter((w) => w.type === 'climate' && w.entityId === id);

  if (!id || !e) {
    return (
      <Card title="Thermostats">
        <T v="caption">No thermostats found in Home Assistant.</T>
      </Card>
    );
  }

  const modes = hvacModes(e).filter((m) => m !== 'fan_only');
  const fans = fanModes(e);
  const toggleIn = (list: string[], v: string, on: boolean) => (on ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <>
      {thermostats.length > 1 && (
        <Card index={0}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityLabel="Thermostat">
            {thermostats.map((t) => (
              <Chip key={t.entity_id} label={nameOf(t)} active={t.entity_id === id} onPress={() => setPicked(t.entity_id)} />
            ))}
          </View>
        </Card>
      )}
      <Card title={`${nameOf(e)} schedule`}>
        <T v="caption" style={{ marginBottom: 12 }}>
          Set different temperatures through the day. Each change holds until the next one; the bar shows the whole day.
        </T>
        <ClimateSchedule entityId={id} />
      </Card>
      <Card title="Options this thermostat offers">
        <T v="caption">Hide modes you never use. Hidden options disappear from the tile, the popup, Rooms and schedules.</T>
        {modes.map((m, i) => (
          <Row
            key={m}
            first={i === 0}
            title={hvacLabel(m)}
            hint={m === 'heat_cool' || m === 'auto' ? 'Keeps the temperature between two setpoints' : undefined}
            right={<Toggle label={`Offer ${hvacLabel(m)}`} value={!prefs.hiddenModes.includes(m)} onChange={(on) => set({ hiddenModes: toggleIn(prefs.hiddenModes, m, on) })} />}
          />
        ))}
        {fans.length > 0 && (
          <>
            <T v="section" style={{ marginTop: 16 }}>Fan</T>
            {fanOptions(fans).map((f, i) => (
              <Row
                key={f.value}
                first={i === 0}
                title={`Fan ${f.label.toLowerCase()}`}
                right={<Toggle label={`Offer fan ${f.label}`} value={!prefs.hiddenFans.includes(f.value)} onChange={(on) => set({ hiddenFans: toggleIn(prefs.hiddenFans, f.value, on) })} />}
              />
            ))}
          </>
        )}
        {presetModes(e).length > 0 && (
          <Row title="Presets" hint={presetModes(e).join(', ')} right={<Toggle label="Offer presets" value={prefs.presets} onChange={(v) => set({ presets: v })} />} />
        )}
      </Card>
      <Card title="On the home screen">
        {tiles.length === 0 ? (
          <T v="caption">No tile for this thermostat on the “{active.name}” dashboard. Add one with the pencil on Home.</T>
        ) : (
          tiles.map((w, ti) => {
            const controls = w.climateControls ?? DEFAULT_CLIMATE_CONTROLS;
            return (
              <View key={w.id} style={{ marginTop: ti ? 12 : 0 }}>
                {tiles.length > 1 && <T v="section">{w.title ?? `Tile ${ti + 1}`}</T>}
                <T v="caption">Choose which controls the tile shows. Bigger tiles fit more.</T>
                {(Object.keys(CONTROL_LABEL) as Controls).map((c, i) => (
                  <Row
                    key={c}
                    first={i === 0}
                    title={CONTROL_LABEL[c]}
                    right={
                      <Toggle
                        label={`Show ${CONTROL_LABEL[c]} on the tile`}
                        value={controls.includes(c)}
                        onChange={(on) => updateWidget(w.id, { climateControls: on ? [...controls.filter((x) => x !== c), c] : controls.filter((x) => x !== c) })}
                      />
                    }
                  />
                ))}
              </View>
            );
          })
        )}
      </Card>
    </>
  );
}
