/// <reference types="jest" />
import { demoCreate, demoDelete, demoEvents } from '@/calendar/demo';
import { eventDayKeys, fromHaEvent, toLocalIso } from '@/calendar/dates';
import { changedFraction } from '@/alerts/rules';
import { cameraFeatures } from '@/camera/features';
import { cameraFolder, clipWhen, forCamera, keptPath, mediaIdFor, splitMediaId, toFileClip } from '@/recordings/folder';
import { absoluteUrl, clipLength, clipTime, dayLabel, matchCameraNode, mergeClips, parseClips, parseDays, pickResolution } from '@/recordings/reolink';
import { crawl, haFolders, parseHaBrowse, parseHtmlIndex, parseWebdavListing } from '@/slideshow/sources';
import { oneTilePerCamera } from '@/widgets/cameraStreams';

const n = (title: string, id: string) => ({ title, media_content_id: `media-source://reolink/${id}` });

describe('reolink recordings', () => {
  test('matching, resolution and days', () => {
    expect(matchCameraNode([n('Front Door Cam', 'CAM|e1|0'), n('Back', 'CAM|e2|0')], 'Front')?.title).toBe('Front Door Cam');
    expect(matchCameraNode([n('A', 'CAM|e1|0'), n('B', 'CAM|e2|0')], 'Zed')).toBeNull();
    expect(matchCameraNode([n('x', 'RES|e1')], 'x')).toBeNull();
    expect(pickResolution([n('Tele', 'RES|e1|0|autotrack_sub'), n('Main', 'RES|e1|0|main')], 'sub')?.title).toBe('Main');
    expect(pickResolution([n('Tele', 'RES|e1|0|autotrack_sub')], 'sub')?.title).toBe('Tele');
    expect(pickResolution([], 'sub')).toBeNull();
    expect(parseDays([n('bad', 'DAY|e1|0|sub|x|y|z')])).toEqual([]);
  });

  test('clips with odd titles, labels and merging', () => {
    const c = parseClips([n('weird title', 'FILE|e1|0|sub|a.mp4'), n('x', 'DAY|e1'), n('09:00 0:0x:10', 'FILE|e1|0|sub|b.mp4')], 'Person');
    expect(c.find((x) => x.id.endsWith('a.mp4'))).toMatchObject({ start: 'weird title', duration: null, triggers: ['Person'] });
    expect(dayLabel('2026-01-02', '2026-01-04')).toMatch(/Jan|2/);
    expect(clipTime('xx')).toBe('xx');
    expect(clipTime('13:05')).toMatch(/1:05/);
    expect(clipLength(null)).toBe('');
    expect(clipLength(3725)).toBeTruthy();
    expect(absoluteUrl('https://x/y', 'http://ha')).toBe('https://x/y');
    expect(absoluteUrl('api/x', 'http://ha/')).toBe('http://ha/api/x');
    const a = { id: '1', start: '09:00:00', duration: 1, triggers: ['Person'], date: '', url: '' } as never;
    const b = { id: '1', start: '09:00:00', duration: 1, triggers: ['Vehicle'], date: '', url: '' } as never;
    const later = { id: '2', start: '10:00:00', duration: 1, triggers: [], date: '', url: '' } as never;
    expect(mergeClips([[a, later], [b]]).map((x) => [x.id, x.triggers])).toEqual([['2', []], ['1', ['Person', 'Vehicle']]]);
  });
});

describe('recordings in a media folder', () => {
  test('dates from names and folders', () => {
    expect(splitMediaId('nope')).toBeNull();
    expect(clipWhen('cam/2026_1_2 3-04.mp4')).toEqual({ date: '2026-01-02', start: '03:04:00' });
    expect(clipWhen('2026/01/02/clip.mp4')).toEqual({ date: '2026-01-02', start: '00:00:00' });
    expect(clipWhen('20260102/x.mp4')).toEqual({ date: '2026-01-02', start: '00:00:00' });
    expect(clipWhen('nothing.mp4')).toBeNull();
    expect(toFileClip({ title: 'x.mp4', media_content_id: 'media-source://media_source/local/x.mp4' })).toBeNull();
    expect(cameraFolder([{ title: 'Front', media_content_id: 'f' }], '')).toBeNull();
    expect(cameraFolder([{ title: 'Front Door Area', media_content_id: 'f' }], 'Front Door')?.media_content_id).toBe('f');
    expect(cameraFolder([{ title: 'Garden', media_content_id: 'f' }], 'Front')).toBeNull();
    const clips = [{ name: 'other' }] as never[];
    expect(forCamera(clips, 'Front', true)).toBe(clips);
    expect(forCamera(clips, 'Front', false)).toBe(clips);
    expect(keptPath('a/Saved/x.mp4', false)).toBe('a/x.mp4');
    expect(keptPath('a/x.mp4', false)).toBe('a/x.mp4');
    expect(mediaIdFor('local', 'a.mp4')).toBe('media-source://media_source/local/a.mp4');
  });
});

describe('slideshow sources', () => {
  test('webdav and html listings skip odd entries', () => {
    const dav = `<d:multistatus><d:response><d:propstat/></d:response><d:response><d:href>/p/.hidden/</d:href></d:response><d:response><d:href>/p/a.jpg</d:href><d:getcontenttype>image/jpeg</d:getcontenttype></d:response></d:multistatus>`;
    expect(parseWebdavListing(dav, 'http://nas/p/').images).toEqual(['http://nas/p/a.jpg']);
    expect(parseWebdavListing('', 'http://nas/p/')).toEqual({ images: [], folders: [] });
    const html = `<a href="http://[bad">x</a><a href="http://other/a.jpg">x</a><a href="./">self</a><a href="@eaDir/">t</a><a href="sub/">s</a><a href="/elsewhere/">e</a><a href="b.png">b</a>`;
    expect(parseHtmlIndex(html, 'http://nas/p')).toEqual({ images: ['http://nas/b.png'], folders: [] });
    expect(parseHtmlIndex(html, 'http://nas/p/')).toEqual({ images: ['http://nas/p/b.png'], folders: ['http://nas/p/sub/'] });
    expect(parseHaBrowse({ title: 'x', media_content_id: 'r' } as never)).toEqual({ images: [], folders: [] });
    expect(parseHaBrowse({ title: 'x', media_content_id: 'r', children: [{ media_content_id: 'a', media_content_type: 'image/png' }, { media_content_id: 'z' }] } as never).images).toEqual(['a']);
    expect(haFolders({ title: 'x', media_content_id: 'r' } as never)).toEqual([]);
  });

  test('crawl skips folders it has seen and broken subfolders', async () => {
    const tree: Record<string, { images: string[]; folders: string[] }> = { r: { images: ['1', '1'], folders: ['a', 'a', 'bad'] }, a: { images: ['2'], folders: ['r'] } };
    const list = async (f: string) => {
      if (!tree[f]) throw new Error('nope');
      return tree[f];
    };
    expect(await crawl('r', list, { depth: 3, max: 9 })).toEqual(['1', '2']);
  });
});

describe('calendar', () => {
  test('demo events can be added and removed', () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start.getTime() + 2 * 86400e3);
    demoCreate({ calendarId: 'calendar.family', summary: 'Added', start: new Date(start.getTime() + 3600e3), end: new Date(start.getTime() + 7200e3), allDay: false } as never);
    const added = demoEvents(start, end).find((e) => e.summary === 'Added')!;
    expect(added).toBeTruthy();
    demoDelete(added.uid!);
    expect(demoEvents(start, end).some((e) => e.summary === 'Added')).toBe(false);
  });

  test('event edges', () => {
    const e = fromHaEvent('c', { summary: 'x', start: { dateTime: '2026-01-01T10:00:00Z' }, end: { dateTime: '2026-01-01T09:00:00Z' } });
    expect(e.end.getTime() - e.start.getTime()).toBe(30 * 60e3);
    const d = fromHaEvent('c', { start: { date: '2026-01-01' }, end: { date: '2026-01-01' } });
    expect(eventDayKeys(d)).toHaveLength(1);
    const noEnd = fromHaEvent('c', { start: { dateTime: '2026-01-01T10:00:00Z' }, end: {} as never });
    expect(noEnd.end > noEnd.start).toBe(true);
    expect(eventDayKeys({ ...d, end: new Date(d.start.getTime() - 86400e3) })).toHaveLength(1);
    const spy = jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(120);
    expect(toLocalIso(new Date(2026, 0, 1, 9, 0))).toMatch(/-02:00$/);
    spy.mockRestore();
  });
});

test('camera features and tiles: edge cases', () => {
  const states = { 'camera.a': { entity_id: 'camera.a', state: 'idle', attributes: { supported_features: 2 } } } as never;
  expect(cameraFeatures({ cameraId: 'camera.a', stream: 'camera.a', states, registry: null, entityDevice: {}, caps: null }).talk).toBe('try');
  const reg = [
    { entity_id: 'camera.a', device_id: 'd' },
    { entity_id: 'camera.a_main', device_id: 'd', disabled_by: 'integration', original_name: 'Main' },
  ];
  expect(cameraFeatures({ cameraId: 'camera.a', stream: null, states, registry: reg as never, entityDevice: {}, caps: null }).disabledStream).toEqual({ entity_id: 'camera.a_main', name: 'Main' });
  expect(cameraFeatures({ cameraId: 'camera.a', stream: null, states, registry: [{ entity_id: 'camera.a_x', device_id: 'd', disabled_by: 'user' }] as never, entityDevice: { 'camera.a': 'd' }, caps: null }).disabledStream?.name).toBe('camera.a_x');
  expect(changedFraction([], [])).toBe(0);
  expect(oneTilePerCamera(['camera.ghost'], [])).toEqual(['camera.ghost']);
});
