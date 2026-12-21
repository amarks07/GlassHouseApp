/// <reference types="jest" />
/**
 * Every widget type at every size it offers, on phone and wall, editing and not, with its
 * demo entity, a missing entity and (where it matters) other states.
 */
import { screen } from '@testing-library/react-native';
import { View } from 'react-native';

import type { WidgetConfig } from '@/state/dashboards';
import { WIDGETS } from '@/widgets/registry';
import { settle, tap } from '../utils/app';
import { renderInApp } from '../utils/harness';

jest.setTimeout(400000);

const CONFIGS: Record<string, Partial<WidgetConfig>[]> = {
  camera: [{ entityId: 'camera.front_door' }, { entityId: 'camera.missing' }],
  light: [{ entityId: 'light.kitchen' }, { entityId: 'light.hallway' }, { entityId: 'light.missing' }],
  lightGroup: [{ entityIds: ['light.kitchen', 'light.hallway', 'light.office'] }, { entityIds: [] }],
  lightFaders: [{ entityIds: ['light.kitchen', 'light.hallway', 'light.office', 'light.porch'] }, { entityIds: ['light.missing'] }],
  buttonList: [{ entityIds: ['lock.front_door', 'lock.back_door', 'cover.garage_door', 'light.kitchen', 'switch.coffee_maker', 'switch.garage_freezer_plug', 'scene.movie', 'script.goodnight'] }, { entityIds: [] }],
  lock: [{ entityId: 'lock.front_door' }, { entityId: 'lock.back_door' }, { entityId: 'lock.missing' }],
  cover: [{ entityId: 'cover.garage_door' }, { entityId: 'cover.missing' }],
  outlet: [{ entityId: 'switch.garage_freezer_plug' }, { entityId: 'switch.coffee_maker_plug' }, { entityId: 'switch.missing' }],
  climate: [{ entityId: 'climate.thermostat', climateControls: ['mode', 'fan', 'preset'] }, { entityId: 'climate.thermostat', climateControls: [] }, { entityId: 'climate.missing' }],
  weather: [{ entityId: 'weather.home', forecast: 'auto' }, { entityId: 'weather.home', forecast: 'hourly' }, { entityId: 'weather.home', forecast: 'daily' }, { entityId: 'weather.home', forecast: 'both' }, { entityId: 'weather.home', forecast: 'none' }, { entityId: 'weather.missing' }],
  scenes: [{ entityIds: ['scene.movie', 'scene.morning', 'script.goodnight'] }, { entityIds: [] }],
  group: [
    {
      title: 'Buttons',
      buttons: [
        { id: 'b1', action: 'entity', entityId: 'light.porch', label: 'Porch', color: '#ffb340' },
        { id: 'b2', action: 'entity', entityId: 'lock.back_door' },
        { id: 'b3', action: 'entity', entityId: 'cover.garage_door' },
        { id: 'b4', action: 'service', service: 'light.turn_on', entityId: 'light.office', label: 'Office on', icon: 'bulb' },
        { id: 'b5', action: 'panel', path: '/energy', label: 'Energy' },
        { id: 'b6', action: 'entity', entityId: 'camera.front_door' },
        { id: 'b7', action: 'entity', entityId: 'scene.movie' },
      ] as never,
    },
    { buttons: [] },
  ],
  externalApp: [{ appId: 'missing' }],
  app: [{ path: '/energy', title: 'Energy', icon: 'bolt' }, { path: 'https://example.com', title: 'Site' }],
  entity: [{ entityId: 'switch.coffee_maker' }, { entityId: 'sensor.indoor_temperature' }, { entityId: 'binary_sensor.porch_motion' }, { entityId: 'sensor.washer_status' }, { entityId: 'fan.missing' }],
};

const cases: [string, 'phone' | 'wall'][] = [];
for (const type of Object.keys(WIDGETS)) for (const size of ['phone', 'wall'] as const) cases.push([type, size]);

test.each(cases)('%s widget on %s', async (type, size) => {
  const meta = WIDGETS[type as keyof typeof WIDGETS];
  for (const cfg of CONFIGS[type] ?? [{}]) {
    for (const [w, h] of meta.sizes) {
      for (const editing of [false, true]) {
        const Comp = meta.component;
        const config = { id: `w_${type}`, type, ...cfg } as WidgetConfig;
        const cell = size === 'phone' ? 80 : 120;
        await renderInApp(
          () => (
            <View testID="probe">
              <Comp config={config} w={w} h={h} width={w * cell} height={h * cell} editing={editing} />
            </View>
          ),
          { size },
        );
        if (!screen.queryByTestId('probe')) throw new Error(`nothing rendered: ${type} ${JSON.stringify(cfg).slice(0, 80)} ${w}x${h} editing=${editing}`);
        if (!editing) {
          // press, then press-and-hold, the first few controls
          for (const el of screen.queryAllByRole('button').slice(0, 4)) {
            await tap(el);
            await tap(el, 'longPress');
          }
          await settle(500);
        }
        await screen.unmount();
      }
    }
  }
});
