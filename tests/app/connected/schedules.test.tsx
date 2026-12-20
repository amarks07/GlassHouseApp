/// <reference types="jest" />
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { toAutomation } from '@/automation/schedules';
import { renderApp, settle } from '../../utils/app';
import { connectedSettings, withFakeHa } from '../../utils/connected';
import { fakeFetch, ha } from '../../utils/fakeHa';

jest.mock('home-assistant-js-websocket', () => require('../../utils/fakeHa').wsModule);
withFakeHa();
jest.setTimeout(120000);

/** A schedule another device made: it lives in Home Assistant as an automation. */
const shared = { id: 'other1', kind: 'power' as const, entityId: 'switch.coffee_maker_plug', enabled: true, time: '07:00', days: [], power: { on: true }, device: 'Coffee Maker Plug' };

function seedHa() {
  const configs: Record<string, unknown> = { glass_house_other1: toAutomation(shared) };
  ha.push([
    {
      entity_id: 'automation.coffee',
      state: 'on',
      attributes: { id: 'glass_house_other1', friendly_name: 'Haus Marks: Coffee Maker Plug · Turn on at 07:00' },
      last_changed: '',
      last_updated: '',
      context: { id: 'c', parent_id: null, user_id: null },
    },
  ]);
  ha.rest['/api/config/automation/config/'] = (method, path, body) => {
    const id = path.split('/').pop()!;
    if (method === 'POST') configs[id] = body;
    if (method === 'DELETE') delete configs[id];
    if (method === 'GET') {
      if (!configs[id]) throw Object.assign(new Error('nope'), { status: 404 });
      return configs[id];
    }
    return { result: 'ok' };
  };
  return configs;
}

async function seedPlugTile() {
  const tile = { id: 'plug', type: 'entity', entityId: 'switch.coffee_maker_plug' };
  await AsyncStorage.setItem(
    'glass-home/dashboards/v1',
    JSON.stringify({ activeId: 'home', dashboards: [{ id: 'home', name: 'Home', widgets: { plug: tile }, layouts: { wall: [{ id: 'plug', x: 0, y: 0, w: 2, h: 2 }] } }] }),
  );
}

async function tap(el: Parameters<typeof fireEvent.press>[0], event = 'press') {
  await act(async () => {
    fireEvent(el, event);
  });
  await settle(600);
}

const posts = () =>
  fakeFetch.mock.calls.filter(([url, init]) => String(url).includes('/api/config/automation/config/') && (init as { method?: string } | undefined)?.method === 'POST').map(([, init]) => JSON.parse((init as { body: string }).body));

test('a plug shows schedules made on other devices, and changes go back to Home Assistant', async () => {
  const configs = seedHa();
  await seedPlugTile();
  await renderApp({ size: 'wall', settings: { ...connectedSettings, schedulesShared: true } });
  await settle(1000);

  await tap(await screen.findByText('Coffee Maker Plug'), 'longPress');
  const button = await screen.findByLabelText('Automations for Coffee Maker Plug, 1 schedule');
  expect(screen.getByText(/Next: .*7:00 AM · Turn on/)).toBeTruthy();

  // the big button switches the plug
  const plugSwitches = screen.getAllByRole('switch', { name: 'Coffee Maker Plug' });
  await tap(plugSwitches[plugSwitches.length - 1]);

  await tap(button);
  expect(screen.getByText('Turn on')).toBeTruthy();

  // turning it off keeps it in Home Assistant with its trigger disabled
  await tap(screen.getByRole('switch', { name: '7:00 AM schedule' }));
  await waitFor(() => expect(posts().some((b) => b.triggers[0].enabled === false)).toBe(true));
  expect(configs.glass_house_other1).toBeTruthy();

  // a new schedule
  await tap(screen.getByRole('button', { name: 'Add schedule' }));
  await tap(screen.getByRole('button', { name: 'Turn off' }));
  await tap(screen.getByRole('button', { name: 'Save schedule' }));
  await waitFor(() => expect(posts().some((b) => b.actions[0]?.action === 'switch.turn_off' && b.variables.haus_marks_schedule.kind === 'power')).toBe(true));

  // and delete the shared one
  await tap(screen.getByLabelText(/^7:00 AM, Every day, Turn on/));
  await tap(screen.getByRole('button', { name: 'Delete' }));
  await tap(screen.getByRole('button', { name: 'Delete schedule' }));
  await waitFor(() => expect(configs.glass_house_other1).toBeUndefined());

  await tap(screen.getByRole('button', { name: 'Back to controls' }));
  expect(screen.getAllByRole('switch', { name: 'Coffee Maker Plug' }).length).toBeGreaterThan(1);
});

test('light schedules from the light popup, uploading this device\'s old schedules once', async () => {
  const configs = seedHa();
  const old = { id: 'mine1', kind: 'power', entityId: 'light.kitchen', enabled: true, time: '21:00', days: [], power: { on: false } };
  await renderApp({ size: 'wall', settings: { ...connectedSettings, schedules: [old] as never } });
  await settle(1500);
  await waitFor(() => expect(configs.glass_house_mine1).toBeTruthy());

  await tap(screen.getAllByText('Kitchen')[0], 'longPress');
  await tap(await screen.findByLabelText(/^Automations for /));
  await tap(screen.getByRole('button', { name: 'Add schedule' }));
  await tap(screen.getByRole('button', { name: '50%' }));
  await tap(screen.getByRole('button', { name: 'Save schedule' }));
  await waitFor(() => expect(posts().some((b) => b.actions[0]?.data?.brightness_pct === 50)).toBe(true));
});
