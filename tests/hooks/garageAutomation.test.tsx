/// <reference types="jest" />
import { act } from '@testing-library/react-native';
import { useEffect } from 'react';

import { GarageAutomationSync } from '@/automation/useGarageAutomation';
import { useSettings, type Settings } from '@/state/settings';
import { settle } from '../utils/app';
import { withFakeHa } from '../utils/connected';
import { ha } from '../utils/fakeHa';
import { renderInApp } from '../utils/harness';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('home-assistant-js-websocket', () => require('../utils/fakeHa').wsModule);
jest.setTimeout(60000);
withFakeHa();

const live = {} as { settings: Settings; update: ReturnType<typeof useSettings>['update'] };
function Probe() {
  const { settings, update } = useSettings();
  useEffect(() => {
    live.settings = settings;
    live.update = update;
  });
  return <GarageAutomationSync />;
}

function record() {
  const calls: { method: string; path: string; body?: Record<string, unknown> }[] = [];
  ha.rest['/api/config/automation/config/'] = (method: string, path: string, body: unknown) => {
    calls.push({ method, path, body: body as Record<string, unknown> });
    return { result: 'ok' };
  };
  return calls;
}

const on = { garageAutoEnabled: true, garageAutoEntities: ['cover.garage_door'], garageAutoPerson: 'person.alex' };

test('saves the garage automation to Home Assistant, and moves it when the person changes', async () => {
  const calls = record();
  await renderInApp(() => <Probe />, { connected: true, settings: on });
  await settle(300);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ method: 'POST', path: '/api/config/automation/config/glass_house_garage_person_alex' });
  expect(calls[0].body).toMatchObject({ alias: 'Haus Marks: garage for Alex', triggers: [{ entity_id: ['person.alex'], to: 'home' }, { entity_id: ['person.alex'], from: 'home' }] });
  expect(live.settings.garageAutoSynced).toMatchObject({ id: 'glass_house_garage_person_alex' });

  // already saved: nothing more is sent
  await act(async () => live.update({ haptics: !live.settings.haptics }));
  await settle(300);
  expect(calls).toHaveLength(1);

  await act(async () => live.update({ garageAutoPerson: 'person.sam' }));
  await settle(300);
  expect(calls.slice(1).map((c) => `${c.method} ${c.path}`)).toEqual([
    'DELETE /api/config/automation/config/glass_house_garage_person_alex',
    'POST /api/config/automation/config/glass_house_garage_person_sam',
  ]);

  // turning it off removes it
  await act(async () => live.update({ garageAutoEnabled: false }));
  await settle(300);
  expect(calls.at(-1)).toMatchObject({ method: 'DELETE', path: '/api/config/automation/config/glass_house_garage_person_sam' });
  expect(live.settings.garageAutoSynced).toMatchObject({ id: null });
});

test('falls back to this phone’s own location entity, and does nothing when never set up', async () => {
  const calls = record();
  await renderInApp(() => <Probe />, { connected: true });
  await settle(300);
  expect(calls).toHaveLength(0);

  await act(async () =>
    live.update({
      ...on,
      garageAutoPerson: null,
      phonePresence: { enabled: true, entityId: 'input_select.glass_house_phone_adam', owner: 'Adam', home: null, radius: 150 },
    }),
  );
  await settle(300);
  expect(calls[0].path).toBe('/api/config/automation/config/glass_house_garage_input_select_glass_house_phone_adam');
});

test('a failed save is kept with its reason and retried on “Try again”', async () => {
  let fail = true;
  const calls: string[] = [];
  ha.rest['/api/config/automation/config/'] = (method: string) => {
    calls.push(method);
    if (fail) throw Object.assign(new Error('nope'), { status: 500 });
    return { result: 'ok' };
  };
  await renderInApp(() => <Probe />, { connected: true, settings: on });
  await settle(300);
  expect(live.settings.garageAutoSynced?.error).toMatch(/500/);
  const tries = calls.length;

  fail = false;
  await act(async () => live.update({ garageAutoSynced: { id: null, sig: 'retry' } }));
  await settle(300);
  expect(calls.length).toBeGreaterThan(tries);
  expect(live.settings.garageAutoSynced?.error).toBeUndefined();
});
