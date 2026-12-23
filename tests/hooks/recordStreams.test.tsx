/// <reference types="jest" />
import { act } from '@testing-library/react-native';
import type { HassEntity } from 'home-assistant-js-websocket';
import { useEffect } from 'react';

import { RecordToFolderSync } from '@/recordings/useRecordToFolder';
import { useSettings } from '@/state/settings';
import { settle } from '../utils/app';
import { withFakeHa } from '../utils/connected';
import { ha } from '../utils/fakeHa';
import { renderInApp } from '../utils/harness';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('home-assistant-js-websocket', () => require('../utils/fakeHa').wsModule);
jest.setTimeout(60000);
withFakeHa();

const live = {} as { s: ReturnType<typeof useSettings> };
function Probe() {
  const s = useSettings();
  useEffect(() => {
    live.s = s;
  });
  return <RecordToFolderSync />;
}

const entity = (entity_id: string, state: string, attributes = {}) =>
  ({ entity_id, state, attributes, last_changed: '', last_updated: '', context: { id: 'c', parent_id: null, user_id: null } }) as HassEntity;
const clear = (n: string, state = 'idle') => entity(`camera.${n}_clear`, state, { friendly_name: `${n} Clear`, supported_features: 2 });

/** a yard camera, a porch camera that only gives snapshots, a battery shed camera, and one (drive) already preloaded by its owner */
function cameras(preloaded: Record<string, boolean>, { admin = true } = {}) {
  const names = ['yard', 'shed', 'drive', 'porch'];
  for (const e of names.flatMap((n) => [n === 'porch' ? entity('camera.porch_clear', 'idle', { supported_features: 0 }) : clear(n), entity(`binary_sensor.${n}_person`, 'off')])) ha.entities = { ...ha.entities, [e.entity_id]: e };
  ha.handlers['config/entity_registry/list'] = () => [
    ...names.flatMap((n) => [
      { entity_id: `camera.${n}_clear`, platform: 'reolink', device_id: n, area_id: null },
      { entity_id: `binary_sensor.${n}_person`, platform: 'reolink', translation_key: 'person', device_id: n, area_id: null },
    ]),
    { entity_id: 'sensor.shed_battery', platform: 'reolink', device_id: 'shed', area_id: null },
  ];
  ha.handlers['camera/get_prefs'] = (m) => ({ preload_stream: !!preloaded[m.entity_id as string], orientation: 1 });
  ha.handlers['camera/update_prefs'] = (m) => {
    if (!admin) throw { code: 'unauthorized', message: 'Unauthorized' };
    preloaded[m.entity_id as string] = m.preload_stream as boolean;
    return {};
  };
  ha.rest['/api/config/automation/config/'] = () => ({ result: 'ok' });
}
const opened = () => ha.conn!.sent.filter((m) => m.type === 'camera/stream').map((m) => m.entity_id);
const recordings = { folder: 'media-source://media_source/local/NAS', mediaRoot: '/media', quality: 'sub' as const };

test('keeps recorded cameras streaming, and undoes only its own when turned off', async () => {
  const preloaded: Record<string, boolean> = { 'camera.drive_clear': true };
  cameras(preloaded);
  await renderInApp(() => <Probe />, { connected: true, settings: { recordings } });
  await settle(500);
  expect(preloaded).toEqual({ 'camera.drive_clear': true, 'camera.yard_clear': true });
  expect(new Set(opened())).toEqual(new Set(['camera.drive_clear', 'camera.yard_clear']));
  expect(live.s.settings.recordStreams).toEqual({ ids: ['camera.yard_clear'] });

  // offline and back: opened again, without swapping streams
  const before = opened().length;
  await act(async () => ha.push([clear('yard', 'unavailable')]));
  await settle(300);
  await act(async () => ha.push([clear('yard')]));
  await settle(300);
  expect(opened().slice(before)).toContain('camera.yard_clear');
  expect(preloaded['camera.yard_clear']).toBe(true);

  await act(async () => live.s.update({ recordings: { ...recordings, save: { before: false } } }));
  await settle(300);
  expect(preloaded).toEqual({ 'camera.drive_clear': true, 'camera.yard_clear': false });
  expect(live.s.settings.recordStreams).toEqual({ ids: [] });
});

test('says so when the account may not change cameras', async () => {
  cameras({}, { admin: false });
  await renderInApp(() => <Probe />, { connected: true, settings: { recordings } });
  await settle(500);
  expect(live.s.settings.recordStreams).toEqual({ ids: [], error: 'Unauthorized' });
});
