/// <reference types="jest" />
import { act } from '@testing-library/react-native';
import type { HassEntity } from 'home-assistant-js-websocket';
import { useEffect } from 'react';

import { garageAutomation, normalizePrefs } from '@/automation/garageAuto';
import { useGarageAutomation } from '@/automation/useGarageAutomation';
import { settle } from '../utils/app';
import { withFakeHa } from '../utils/connected';
import { ha } from '../utils/fakeHa';
import { renderInApp } from '../utils/harness';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('home-assistant-js-websocket', () => require('../utils/fakeHa').wsModule);
jest.setTimeout(60000);
withFakeHa();

const live = {} as { g: ReturnType<typeof useGarageAutomation> };
function Probe() {
  const g = useGarageAutomation();
  useEffect(() => {
    live.g = g;
  });
  return null;
}

type Call = { method: string; path: string; body?: Record<string, unknown> };
/** a pretend automation store: config id → config */
function automations(saved: Record<string, unknown> = {}) {
  const calls: Call[] = [];
  ha.rest['/api/config/automation/config/'] = (method: string, path: string, body: unknown) => {
    const id = path.split('/').pop()!;
    calls.push({ method, path, body: body as Record<string, unknown> });
    if (method === 'GET') {
      if (!(id in saved)) throw Object.assign(new Error('Not found'), { status: 404 });
      return saved[id];
    }
    if (method === 'DELETE') delete saved[id];
    else saved[id] = body;
    return { result: 'ok' };
  };
  return { calls, saved };
}

const automationEntity = (id: string, name: string) =>
  ({ entity_id: `automation.${id}`, state: 'on', attributes: { id, friendly_name: name }, last_changed: '', last_updated: '', context: { id: 'c', parent_id: null, user_id: null } }) as HassEntity;

test('saves one home-wide automation watching everyone chosen', async () => {
  const { calls, saved } = automations();
  await renderInApp(() => <Probe />, { connected: true });
  await settle(300);
  expect(live.g.ready).toBe(true);
  expect(live.g.prefs.enabled).toBe(false);
  expect(calls.filter((c) => c.method !== 'GET')).toHaveLength(0);

  await act(async () => live.g.save({ enabled: true, people: ['person.alex'], doors: ['cover.garage_door'] }));
  await act(async () => live.g.save({ people: ['person.alex', 'person.sam'] }));
  await settle(300);
  const posts = calls.filter((c) => c.method === 'POST');
  expect(posts.at(-1)).toMatchObject({ path: '/api/config/automation/config/glass_house_garage_home' });
  expect(saved.glass_house_garage_home).toMatchObject({
    triggers: [
      { entity_id: ['person.alex', 'person.sam'], to: 'home' },
      { entity_id: ['person.alex', 'person.sam'], from: 'home' },
    ],
  });
  expect(live.g.saving).toBe(false);
  expect(live.g.prefs.people).toEqual(['person.alex', 'person.sam']);
});

test('shows what another device saved', async () => {
  const prefs = normalizePrefs({ enabled: true, people: ['person.sam'], doors: ['cover.garage_door'], closeWhen: 'everyone' });
  automations({ glass_house_garage_home: garageAutomation(prefs) });
  await renderInApp(() => <Probe />, { connected: true });
  await settle(300);
  expect(live.g.prefs).toEqual(prefs);
});

test('folds the older one-person automations into it, then removes them', async () => {
  const old = (person: string, door: string) => ({ id: 'x', variables: { haus_marks_garage: { enabled: true, person, doors: [door], open: true, close: true, minAway: 5 } } });
  const { calls, saved } = automations({ glass_house_garage_person_alex: old('person.alex', 'cover.left'), glass_house_garage_person_sam: old('person.sam', 'cover.right') });
  ha.push([automationEntity('glass_house_garage_person_alex', 'Haus Marks: garage for Alex'), automationEntity('glass_house_garage_person_sam', 'Haus Marks: garage for Sam')]);
  await renderInApp(() => <Probe />, { connected: true });
  await settle(500);
  expect(Object.keys(saved)).toEqual(['glass_house_garage_home']);
  expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([
    '/api/config/automation/config/glass_house_garage_person_alex',
    '/api/config/automation/config/glass_house_garage_person_sam',
  ]);
  expect(live.g.prefs).toMatchObject({ enabled: true, people: ['person.alex', 'person.sam'], doors: ['cover.left', 'cover.right'] });
});

test('a failed save says why, and is tried again on “Try again”', async () => {
  let fail = true;
  const store = automations();
  const inner = ha.rest['/api/config/automation/config/'];
  ha.rest['/api/config/automation/config/'] = (method: string, path: string, body: unknown) => {
    if (method === 'POST' && fail) throw Object.assign(new Error('nope'), { status: 500 });
    return inner(method, path, body);
  };
  await renderInApp(() => <Probe />, { connected: true });
  await settle(300);
  await act(async () => live.g.save({ enabled: true, people: ['person.alex'], doors: ['cover.garage_door'] }));
  await settle(300);
  expect(live.g.error).toMatch(/Couldn't save to Home Assistant: .*500/);

  fail = false;
  await act(async () => live.g.retry());
  await settle(300);
  expect(live.g.error).toBeNull();
  expect(store.saved.glass_house_garage_home).toBeDefined();
});

test('a user who isn’t an administrator is told why it can’t be read', async () => {
  ha.rest['/api/config/automation/config/'] = () => {
    throw Object.assign(new Error('Unauthorized'), { status: 401 });
  };
  await renderInApp(() => <Probe />, { connected: true });
  await settle(300);
  expect(live.g.error).toMatch(/administrator/);
});
