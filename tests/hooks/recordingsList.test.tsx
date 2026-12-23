/// <reference types="jest" />
import { screen } from '@testing-library/react-native';
import { useEffect } from 'react';

import { useSheets } from '@/sheets/context';
import { settle, tap } from '../utils/app';
import { withFakeHa } from '../utils/connected';
import { ha } from '../utils/fakeHa';
import { renderInApp } from '../utils/harness';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('home-assistant-js-websocket', () => require('../utils/fakeHa').wsModule);
jest.setTimeout(60000);
withFakeHa();

const NAS = 'media-source://media_source/local/NAS';
const dir = (id: string, title = id.split('/').pop()!) => ({ title, media_content_id: id, can_expand: true });
const file = (id: string) => ({ title: id.split('/').pop()!, media_content_id: id, can_play: true, can_expand: false });
const reolink = (title: string, id: string) => dir(`media-source://reolink/${id}`, title);

/** Front Door and Driveway save files, one file names no camera, Backyard has an SD card, Garage's doesn't answer. */
const TREE: Record<string, object[]> = {
  [NAS]: [dir(`${NAS}/Front Door`), dir(`${NAS}/Driveway`), dir(`${NAS}/2026`)],
  [`${NAS}/Front Door`]: [file(`${NAS}/Front Door/Front Door_20261214090000.mp4`)],
  [`${NAS}/Driveway`]: [file(`${NAS}/Driveway/Driveway_20261214100000.mp4`)],
  [`${NAS}/2026`]: [file(`${NAS}/2026/RecM01_20261214110000.mp4`)],
  'media-source://reolink': [reolink('Backyard', 'CAM|b|0'), reolink('Garage', 'CAM|g|0'), reolink('Driveway', 'CAM|d|0')],
  'media-source://reolink/CAM|b|0': [reolink('Low resolution', 'RES|b|0|sub')],
  'media-source://reolink/RES|b|0|sub': [reolink('2026/12/14', 'DAY|b|0|sub|2026|12|14')],
  'media-source://reolink/DAY|b|0|sub|2026|12|14': [{ title: '12:00:00 0:00:20 Animal', media_content_id: 'media-source://reolink/FILE|b|0|sub|x.mp4|1|2' }],
};

function Opener({ entityId }: { entityId: string }) {
  const { open } = useSheets();
  useEffect(() => {
    const t = setTimeout(() => open({ kind: 'camera', entityId }), 100);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

async function openCamera(entityId: string) {
  ha.handlers['media_source/browse_media'] = (m) => {
    const id = String(m.media_content_id);
    if (!TREE[id]) throw new Error(`no ${id}`);
    return { title: 'x', media_content_id: id, can_expand: true, children: TREE[id] };
  };
  await renderInApp(() => <Opener entityId={entityId} />, { connected: true, size: 'wall', settings: { recordings: { folder: NAS, folderTitle: 'NAS', mediaRoot: '/media', quality: 'sub' } } });
  await settle(1500);
}

const clips = () => screen.queryAllByRole('button', { name: /^Play recording/ }).map((b) => String(b.props.accessibilityLabel).replace(/\s/g, ' '));
const everyCamera = () => screen.getByRole('checkbox', { name: 'All cameras' });

test('the list is the camera being viewed, and follows it', async () => {
  await openCamera('camera.front_door');
  expect(everyCamera().props.accessibilityState).toMatchObject({ checked: false });
  expect(clips()).toEqual([expect.stringMatching(/ at 9:00 AM$/)]);
  await tap(screen.getByText('Driveway'));
  await settle(1000);
  expect(clips()).toEqual([expect.stringMatching(/ at 10:00 AM$/)]);
  // no files: its own storage
  await tap(screen.getByText('Backyard'));
  await settle(1000);
  expect(clips()).toEqual([expect.stringMatching(/ at 12:00 PM, Animal$/)]);
});

test('All cameras: one list, each clip with its camera, and unticking goes back', async () => {
  await openCamera('camera.front_door');
  await tap(everyCamera());
  await settle(1000);
  expect(clips()).toEqual([
    expect.stringMatching(/from Backyard, .* 12:00 PM/),
    expect.stringMatching(/from Unknown camera, .* 11:00 AM/),
    expect.stringMatching(/from Driveway, .* 10:00 AM/),
    expect.stringMatching(/from Front Door, .* 9:00 AM/),
  ]);
  expect(screen.getByText("Couldn't load recordings from Garage.")).toBeTruthy();
  // files can be deleted, camera storage can only be watched
  expect(screen.getAllByRole('button', { name: 'Delete recording' })).toHaveLength(3);
  // the title says whose recording is playing
  await tap(screen.getByRole('button', { name: /from Driveway/ }));
  await settle(500);
  expect(screen.getAllByText('Driveway').length).toBeGreaterThan(1);
  await tap(everyCamera());
  await settle(1000);
  expect(clips()).toEqual([expect.stringMatching(/ at 9:00 AM$/)]);
});

test("a camera with nothing never shows another camera's", async () => {
  delete (TREE as Record<string, unknown>)['media-source://reolink'];
  await openCamera('camera.backyard');
  expect(clips()).toEqual([]);
  expect(screen.getByText(/No recordings found for Backyard\. 1 in NAS doesn't say which camera it's from: turn on All cameras/)).toBeTruthy();
});
