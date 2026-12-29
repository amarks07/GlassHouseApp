/// <reference types="jest" />
import { act } from '@testing-library/react-native';
import { useEffect } from 'react';

import { useAppBridge, type Post } from '@/apps/bridge';
import type { InstalledApp } from '@/apps/manifest';
import { useHass } from '@/ha/HomeAssistantProvider';
import { settle } from '../utils/app';
import { ha } from '../utils/fakeHa';
import { withFakeHa } from '../utils/connected';
import { renderInApp } from '../utils/harness';

jest.mock('home-assistant-js-websocket', () => require('../utils/fakeHa').wsModule);
withFakeHa();

jest.setTimeout(60000);

const app = {
  manifest: {
    manifestVersion: 1,
    id: 'test.app',
    name: 'Test app',
    version: '1',
    entry: 'https://app/index.html',
    modes: ['popup', 'widget'],
    permissions: { entities: ['light.*', 'lock.front_door'], services: ['light.turn_on', 'lock.*'], cameras: true },
    color: '#123456',
  },
  source: 'https://app/glasshouse-app.json',
  installedAt: 0,
} as unknown as InstalledApp;

const live = {} as { handle: (raw: unknown) => Promise<void>; store: ReturnType<typeof useHass>['store'] };
const posted: Record<string, unknown>[] = [];
const post: Post = (m) => posted.push(m as Record<string, unknown>);
const onClose = jest.fn();

function Probe({ mode, a = app }: { mode: 'popup' | 'widget' | 'tab'; a?: InstalledApp }) {
  const handle = useAppBridge(a, mode, { w: 2, h: 2 }, post, onClose);
  const { store } = useHass();
  useEffect(() => {
    live.handle = handle;
    live.store = store;
  });
  return null;
}

const ask = async (type: string, payload?: Record<string, unknown>) => {
  posted.length = 0;
  await act(async () => {
    const p = live.handle({ gh: 1, id: 'r1', type, payload });
    jest.advanceTimersByTime(1000);
    await p;
  });
  return posted.find((m) => m.id === 'r1');
};

test('answers every request type within the app permissions', async () => {
  await renderInApp(() => <Probe mode="popup" />);
  expect(posted.some((m) => m.event === 'theme')).toBe(true);
  expect(await ask('ready')).toMatchObject({ ok: true, result: { appId: 'test.app', mode: 'popup', demo: true } });
  const all = (await ask('getStates'))!.result as Record<string, unknown>;
  expect(Object.keys(all).every((id) => id.startsWith('light.') || id === 'lock.front_door')).toBe(true);
  expect(Object.keys((await ask('getStates', { entityIds: ['light.kitchen', 'lock.back_door'] }))!.result as object)).toEqual(['light.kitchen']);
  expect(Object.keys((await ask('subscribe', { entityIds: ['light.kitchen', 'camera.front_door'] }))!.result as object)).toEqual(['light.kitchen']);
  expect(await ask('subscribe')).toMatchObject({ ok: true });
  // a subscribed entity changing is pushed to the app
  posted.length = 0;
  await act(async () => {
    live.store.patch([{ ...live.store.get('light.kitchen')!, state: 'off', last_updated: 'x' }]);
    live.store.patch([{ ...live.store.get('light.office')!, state: 'off', last_updated: 'y' }]);
  });
  expect(posted.filter((m) => m.event === 'state')).toHaveLength(1);
  expect(await ask('unsubscribe', { entityIds: ['light.kitchen'] })).toMatchObject({ ok: true });
  expect(await ask('unsubscribe')).toMatchObject({ ok: true });
  expect(await ask('callService', { domain: 'light', service: 'turn_on', data: { entity_id: 'light.kitchen' } })).toMatchObject({ ok: true });
  expect(await ask('callService', { domain: 'switch', service: 'toggle' })).toMatchObject({ ok: false });
  expect(await ask('callService', {})).toMatchObject({ ok: false });
  expect(await ask('openCamera', { entityId: 'camera.front_door' })).toMatchObject({ ok: true });
  expect(await ask('openCamera', { entityId: 'light.kitchen' })).toMatchObject({ ok: false });
  expect(await ask('openCamera')).toMatchObject({ ok: false });
  expect(await ask('notify', { title: 'Hi', message: 'There' })).toMatchObject({ ok: true });
  expect(await ask('notify')).toMatchObject({ ok: true });
  expect(await ask('close')).toMatchObject({ ok: true, result: true });
  expect(onClose).toHaveBeenCalled();
  expect(await ask('teleport')).toMatchObject({ ok: false, error: 'unknown request "teleport"' });
  await settle(16000);
});

test('to-do lists: only allowed lists open', async () => {
  const todo = { ...app, manifest: { ...app.manifest, permissions: { entities: ['todo.shopping_list', 'light.*'], services: [], cameras: false } } } as InstalledApp;
  await renderInApp(() => <Probe mode="popup" a={todo} />);
  expect(await ask('subscribeTodo', { entityId: 'todo.shopping_list' })).toMatchObject({ ok: true });
  expect(await ask('unsubscribeTodo', { entityId: 'todo.shopping_list' })).toMatchObject({ ok: true });
  expect(await ask('unsubscribeTodo')).toMatchObject({ ok: true });
  expect(await ask('subscribeTodo', { entityId: 'todo.private' })).toMatchObject({ ok: false });
  expect(await ask('subscribeTodo', { entityId: 'light.kitchen' })).toMatchObject({ ok: false });
  expect(await ask('subscribeTodo')).toMatchObject({ ok: false });
});

test('to-do items reach the app live, again after it reloads, and stop when it leaves', async () => {
  const todo = { ...app, manifest: { ...app.manifest, permissions: { entities: ['todo.shopping_list'], services: [], cameras: false } } } as InstalledApp;
  const list = { items: [{ uid: '1', summary: 'Milk', status: 'needs_action' }] };
  await renderInApp(() => <Probe mode="popup" a={todo} />, { connected: true });
  const events = () => posted.filter((m) => m.event === 'todo');
  const feeds = () => ha.conn!.subs.filter((s) => s.msg.type === 'todo/item/subscribe');

  expect(await ask('subscribeTodo', { entityId: 'todo.shopping_list' })).toMatchObject({ ok: true });
  expect(feeds().map((s) => s.msg.entity_id)).toEqual(['todo.shopping_list']);
  await act(async () => ha.conn!.emit('todo/item/subscribe', list));
  expect(events()).toEqual([{ gh: 1, event: 'todo', payload: { entity_id: 'todo.shopping_list', items: list.items } }]);

  // the page reloaded and asked again: one feed, not two
  expect(await ask('subscribeTodo', { entityId: 'todo.shopping_list' })).toMatchObject({ ok: true });
  expect(feeds()).toHaveLength(1);

  expect(await ask('unsubscribeTodo', { entityId: 'todo.shopping_list' })).toMatchObject({ ok: true });
  expect(feeds()).toHaveLength(0);

  // Home Assistant's own reason is passed on
  ha.conn!.subscribeMessage = () => Promise.reject({ code: 'invalid_entity_id', message: 'To-do list entity not found: todo.shopping_list' });
  expect(await ask('subscribeTodo', { entityId: 'todo.shopping_list' })).toMatchObject({ ok: false, error: 'To-do list entity not found: todo.shopping_list' });
});

test('ignores junk and reports failures', async () => {
  const noCams = { ...app, manifest: { ...app.manifest, permissions: { ...app.manifest.permissions, cameras: false } } } as InstalledApp;
  await renderInApp(() => <Probe mode="widget" a={noCams} />);
  posted.length = 0;
  await act(async () => {
    await live.handle('not json');
    await live.handle(JSON.stringify({ gh: 2, id: 'x', type: 'ready' }));
    await live.handle(null);
  });
  expect(posted).toEqual([]);
  expect(await ask('close')).toMatchObject({ ok: true, result: false });
  expect(await ask('openCamera', { entityId: 'camera.front_door' })).toMatchObject({ ok: false });
  const spy = jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
    throw new Error('boom');
  });
  expect(await ask('ready')).toMatchObject({ ok: false, error: 'boom' });
  spy.mockImplementation(() => {
    throw 'raw';
  });
  expect(await ask('ready')).toMatchObject({ ok: false, error: 'request failed' });
  spy.mockRestore();
});
