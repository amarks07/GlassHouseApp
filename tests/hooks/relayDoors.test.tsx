/// <reference types="jest" />
import { act } from '@testing-library/react-native';
import { useEffect } from 'react';

import { templateOptions, type RelayDoorConfig } from '@/relays/relayDoor';
import { useRelayDoors } from '@/relays/useRelayDoors';
import { useHass } from '@/ha/HomeAssistantProvider';
import { useGarageAutomation } from '@/automation/useGarageAutomation';
import { settle } from '../utils/app';
import { withFakeHa } from '../utils/connected';
import { ha } from '../utils/fakeHa';
import { renderInApp } from '../utils/harness';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('home-assistant-js-websocket', () => require('../utils/fakeHa').wsModule);
jest.setTimeout(60000);
withFakeHa();

type Hook = ReturnType<typeof useRelayDoors>;
const live = {} as { r: Hook; store: ReturnType<typeof useHass>['store']; auto: string[]; garage: ReturnType<typeof useGarageAutomation> };

function Probe() {
  const r = useRelayDoors();
  const { store } = useHass();
  const garage = useGarageAutomation();
  useEffect(() => {
    live.r = r;
    live.store = store;
    live.garage = garage;
    live.auto = garage.prefs.doors;
  });
  return null;
}

const shop: RelayDoorConfig = {
  name: 'Shop door',
  kind: 'garage',
  mode: 'pulse',
  relay: 'switch.shop_door_relay',
  pulseMs: 500,
  sensor: 'binary_sensor.shop_door_contact',
  closedState: 'off',
};
const gate: RelayDoorConfig = { name: 'Side gate', kind: 'gate', mode: 'pair', relay: 'switch.side_gate_open', closeRelay: 'switch.side_gate_close', stopRelay: 'switch.side_gate_open', pulseMs: 500, sensor: '', closedState: 'off' };

/** run a hook action while time moves, so its waits finish */
async function run<T>(fn: () => Promise<T>): Promise<{ value?: T; error?: Error }> {
  let out: { value?: T; error?: Error } | null = null;
  await act(async () => {
    fn().then(
      (value) => (out = { value }),
      (error: Error) => (out = { error }),
    );
    await until(() => out !== null);
  });
  await settle(100);
  await act(async () => until(() => live.r.doors !== null, 40));
  return out!;
}

/** flush promises and move time until `done`, or give up */
async function until(done: () => boolean, rounds = 200) {
  for (let i = 0; i < rounds && !done(); i++) {
    for (let j = 0; j < 20; j++) await Promise.resolve();
    jest.advanceTimersByTime(50);
  }
}

async function mount(opts: Parameters<typeof renderInApp>[1]) {
  const r = await renderInApp(() => <Probe />, opts);
  await act(async () => until(() => live.r.doors !== null || !live.r.available));
  return r;
}

test('the demo house keeps doors in memory: add, rename, delete', async () => {
  await renderInApp(() => <Probe />);
  await act(async () => live.garage.save({ doors: ['cover.shop_door'] }));
  await settle(100);
  expect(live.r.available).toBe(true);
  expect(live.r.doors).toEqual([]);

  expect((await run(() => live.r.save(shop))).value).toBe('cover.shop_door');
  expect(live.store.get('cover.shop_door')).toMatchObject({ attributes: { friendly_name: 'Shop door', device_class: 'garage', supported_features: 3 } });
  expect((await run(() => live.r.save(gate))).value).toBe('cover.side_gate');
  expect(live.store.get('cover.side_gate')!.attributes.supported_features).toBe(11);
  expect(live.store.get('cover.side_gate')!.state).toBe('closed');
  expect(live.r.doors).toHaveLength(2);

  const door = live.r.doors![0];
  expect((await run(() => live.r.save({ ...shop, name: 'Workshop', kind: '' }, door))).value).toBe('cover.shop_door');
  expect(live.r.doors![0].config.name).toBe('Workshop');
  expect(live.store.get('cover.shop_door')!.attributes.device_class).toBeUndefined();

  await run(() => live.r.remove(live.r.doors![0]));
  expect(live.store.get('cover.shop_door')).toBeUndefined();
  expect(live.auto).toEqual([]);
  await run(() => live.r.remove(live.r.doors![0]));
  expect(live.r.doors).toEqual([]);
  // a door with no entity yet can still be removed
  await run(() => live.r.remove({ entryId: 'x', entityId: null, config: shop }));
});

/** a pretend template integration that remembers its helpers */
function fakeTemplates(opts: { createStep?: string; createResult?: unknown; optionsResult?: string; neverRegister?: boolean } = {}) {
  const entries = [{ entry_id: 'e1', title: 'Shop door' }, { entry_id: 'e2', title: 'Orphan' }, { entry_id: 'e3', title: 'Junk' }];
  const reg = [
    { entity_id: 'cover.shop_door', config_entry_id: 'e1' },
    { entity_id: 'cover.junk', config_entry_id: 'e3' },
    { entity_id: 'sensor.other', config_entry_id: 'e2' },
  ];
  const calls: { method: string; path: string; body?: unknown }[] = [];
  let created = false;
  ha.handlers['config/entity_registry/list'] = () => (created && !opts.neverRegister ? [...reg, { entity_id: 'cover.new_door', config_entry_id: 'e9' }] : reg);
  ha.handlers['config_entries/update'] = () => ({});
  ha.rest['/api/config/config_entries/entry'] = () => entries;
  ha.rest['/api/config/config_entries/entry/'] = (method, path) => {
    calls.push({ method, path });
    return {};
  };
  ha.rest['/api/config/config_entries/options/flow'] = (method, path, body) => {
    calls.push({ method, path, body });
    const handler = (body as { handler: string }).handler;
    const saved = handler === 'e1' ? templateOptions(shop, { forCreate: false }) : {};
    return { type: 'form', flow_id: `of-${handler}`, data_schema: Object.entries(saved).map(([name, v]) => ({ name, description: { suggested_value: v } })) };
  };
  ha.rest['/api/config/config_entries/options/flow/'] = (method, path, body) => {
    calls.push({ method, path, body });
    if (method === 'DELETE') throw new Error('gone');
    return opts.optionsResult === 'error' ? { type: 'form', errors: { base: 'bad template' } } : { type: 'create_entry' };
  };
  ha.rest['/api/config/config_entries/flow'] = (method, path, body) => {
    calls.push({ method, path, body });
    return { type: 'menu', flow_id: 'f1' };
  };
  ha.rest['/api/config/config_entries/flow/'] = (method, path, body) => {
    calls.push({ method, path, body });
    if (method === 'DELETE') return {};
    if ((body as { next_step_id?: string }).next_step_id) return { type: 'form', step_id: opts.createStep ?? 'cover' };
    created = true;
    return opts.createResult ?? { type: 'create_entry', result: { entry_id: 'e9' } };
  };
  return calls;
}

test('reads, adds, edits and deletes doors saved in Home Assistant', async () => {
  const calls = fakeTemplates();
  await mount({ connected: true });
  await act(async () => live.garage.save({ doors: ['cover.shop_door', 'cover.other'] }));
  await settle(100);
  expect(live.auto).toEqual(['cover.shop_door', 'cover.other']);
  expect(live.r.loading).toBe(false);
  expect(live.r.doors).toEqual([expect.objectContaining({ entryId: 'e1', entityId: 'cover.shop_door', config: expect.objectContaining({ relay: 'switch.shop_door_relay' }) })]);

  // new door: the template flow, then wait for the entity to be registered
  expect((await run(() => live.r.save({ ...shop, name: 'New door' }))).value).toBe('cover.new_door');
  expect(calls.some((c) => c.path === '/api/config/config_entries/flow/f1' && (c.body as { name?: string })?.name === 'New door')).toBe(true);

  // edit and rename
  const door = live.r.doors![0];
  const optionSaves = () => calls.filter((c) => c.method === 'POST' && c.path.startsWith('/api/config/config_entries/options/flow/')).length;
  const before = optionSaves();
  expect((await run(() => live.r.save({ ...shop, name: ' Renamed ' }, door))).value).toBe('cover.shop_door');
  expect(ha.conn!.sent.some((m) => m.type === 'config/entity_registry/update' && m.name === 'Renamed')).toBe(true);
  expect(ha.conn!.sent.some((m) => m.type === 'config_entries/update' && m.title === 'Renamed')).toBe(true);
  // a new name alone doesn't save the door's setup again
  expect(optionSaves()).toBe(before);
  // same name, new setup: saved, no rename
  ha.conn!.sent.length = 0;
  await run(() => live.r.save({ ...shop, pulseMs: 800 }, door));
  expect(optionSaves()).toBe(before + 1);
  expect(ha.conn!.sent.some((m) => m.type === 'config_entries/update')).toBe(false);

  await run(() => live.r.remove(door));
  expect(calls.some((c) => c.method === 'DELETE' && c.path === '/api/config/config_entries/entry/e1')).toBe(true);
  expect(live.auto).toEqual(['cover.other']);
});

test('a rename shows from the registry right away, and a refused rename says so', async () => {
  fakeTemplates();
  // Home Assistant already has the new name; the live state hasn't caught up yet
  const list = ha.handlers['config/entity_registry/list']!;
  ha.handlers['config/entity_registry/list'] = (msg) => (list(msg) as { entity_id: string }[]).map((r) => (r.entity_id === 'cover.shop_door' ? { ...r, name: 'Big garage' } : r));
  await mount({ connected: true });
  expect(live.r.doors![0].config.name).toBe('Big garage');

  ha.handlers['config/entity_registry/update'] = () => {
    throw { code: 'unauthorized', message: 'Unauthorized' };
  };
  expect((await run(() => live.r.save({ ...shop, name: 'Garage' }, live.r.doors![0]))).error!.message).toBe("Home Assistant didn't rename it: Unauthorized");
  // a door Home Assistant hasn't registered yet
  expect((await run(() => live.r.save({ ...shop, name: 'Garage' }, { entryId: 'e1', entityId: null, config: shop }))).error!.message).toMatch(/still setting this door up/);
});

test('explains when Home Assistant refuses a door', async () => {
  fakeTemplates({ optionsResult: 'error', createResult: { type: 'abort', reason: 'already_configured' } });
  await mount({ connected: true });
  const door = live.r.doors![0];
  expect((await run(() => live.r.save({ ...shop, pulseMs: 800 }, door))).error!.message).toBe("Home Assistant didn't accept it: bad template.");
  expect((await run(() => live.r.save(shop))).error!.message).toBe('Home Assistant stopped: already_configured.');
});

test.each([
  [{ type: 'form' }, "Home Assistant didn't accept it."],
  [{ type: 'abort' }, 'Home Assistant stopped: unknown reason.'],
])('a refused new door says why (%j)', async (createResult, message) => {
  fakeTemplates({ createResult });
  await mount({ connected: true });
  expect((await run(() => live.r.save(shop))).error!.message).toBe(message);
});

test('an old Home Assistant without cover helpers', async () => {
  fakeTemplates({ createStep: 'sensor' });
  await mount({ connected: true });
  expect((await run(() => live.r.save(shop))).error!.message).toMatch(/can’t make cover helpers/);
});

test('a new door whose entity never shows up, or has no entry id', async () => {
  fakeTemplates({ neverRegister: true });
  await mount({ connected: true });
  expect((await run(() => live.r.save(shop))).value).toBeNull();
});

test('a new door returned as a bare entry id', async () => {
  fakeTemplates({ createResult: { type: 'create_entry', result: 'e9' } });
  await mount({ connected: true });
  expect((await run(() => live.r.save(shop))).value).toBe('cover.new_door');
});

test('a new door with no entry id', async () => {
  fakeTemplates({ createResult: { type: 'create_entry' } });
  await mount({ connected: true });
  expect((await run(() => live.r.save(shop))).value).toBeNull();
});

test('a load failure is shown, and an unmounted hook ignores late answers', async () => {
  ha.rest['/api/config/config_entries/entry'] = () => {
    throw Object.assign(new Error('nope'), { status: 401 });
  };
  const r = await mount({ connected: true });
  expect(live.r.doors).toEqual([]);
  expect(live.r.error).toBeTruthy();
  // a slow answer after unmount is dropped
  let release!: () => void;
  ha.rest['/api/config/config_entries/entry'] = () => new Promise((res) => (release = () => res([])));
  await act(async () => live.r.refresh());
  await r.unmount();
  await act(async () => release());
});

test('nothing to load while offline', async () => {
  ha.connectError = 1;
  await mount({ connected: true });
  expect(live.r.available).toBe(false);
  expect(live.r.loading).toBe(false);
  expect(live.r.doors).toBeNull();
});
