/// <reference types="jest" />
import { act } from '@testing-library/react-native';
import { useEffect } from 'react';

import { useAppBridge, type Post } from '@/apps/bridge';
import type { InstalledApp } from '@/apps/manifest';
import { useHass } from '@/ha/HomeAssistantProvider';
import { settle } from '../utils/app';
import { renderInApp } from '../utils/harness';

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
