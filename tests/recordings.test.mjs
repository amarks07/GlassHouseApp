import { test } from 'node:test';
import assert from 'node:assert/strict';
import { absoluteUrl, cameraKey, clipLength, dayLabel, matchCameraNode, parseClips, parseDays, pickResolution, triggerFolders } from '../src/recordings/reolink.ts';

const n = (title, id) => ({ title, media_content_id: `media-source://reolink/${id}` });

test('matches the camera node by name', () => {
  const nodes = [n('Front Door', 'CAM|e1|0'), n('Driveway', 'CAM|e2|0')];
  assert.equal(matchCameraNode(nodes, 'Front Door Fluent').title, 'Front Door');
  assert.equal(matchCameraNode(nodes, 'Driveway Snapshots Clear').title, 'Driveway');
  assert.equal(matchCameraNode(nodes, 'Garden'), null);
  assert.equal(matchCameraNode([nodes[0]], 'Anything').title, 'Front Door');
  assert.equal(cameraKey('Front-Door Camera'), 'front door');
});

test('picks low or high resolution', () => {
  const nodes = [n('Low resolution', 'RES|e1|0|sub'), n('High resolution', 'RES|e1|0|main'), n('Telephoto low resolution', 'RES|e1|0|autotrack_sub')];
  assert.equal(pickResolution(nodes, 'sub').title, 'Low resolution');
  assert.equal(pickResolution(nodes, 'main').title, 'High resolution');
});

test('days newest first', () => {
  const d = parseDays([n('2026/12/13', 'DAY|e1|0|sub|2026|12|13'), n('2026/12/14', 'DAY|e1|0|sub|2026|12|14'), n('x', 'RES|e1|0|sub')]);
  assert.deepEqual(d.map((x) => x.date), ['2026-12-14', '2026-12-13']);
});

test('clips: start, length, triggers, newest first, merged across trigger folders', () => {
  const c = parseClips([n('09:02:10 0:00:32 Person Vehicle', 'FILE|e1|0|sub|a.mp4|1|2'), n('15:04:51 0:01:05', 'FILE|e1|0|sub|b.mp4|3|4')]);
  assert.deepEqual(c.map((x) => x.start), ['15:04:51', '09:02:10']);
  assert.equal(c[1].duration, 32);
  assert.deepEqual(c[1].triggers, ['Person', 'Vehicle']);
  const merged = parseClips([n('09:02:10 0:00:32', 'FILE|e1|0|sub|a.mp4|1|2'), n('09:02:10 0:00:32', 'FILE|e1|0|sub|a.mp4|1|2')], 'Person');
  assert.equal(merged.length, 1);
  assert.deepEqual(triggerFolders([n('Person', 'EVE|e1|0|sub|2026|12|14|PEOPLE')]), [{ id: 'media-source://reolink/EVE|e1|0|sub|2026|12|14|PEOPLE', trigger: 'Person' }]);
});

test('labels and urls', () => {
  assert.equal(dayLabel('2026-12-14', '2026-12-14'), 'Today');
  assert.equal(dayLabel('2026-12-13', '2026-12-14'), 'Yesterday');
  assert.equal(dayLabel('2026-03-01', '2026-03-02'), 'Yesterday');
  assert.equal(clipLength(65), '1:05');
  assert.equal(clipLength(3730), '1:02:10');
  assert.equal(absoluteUrl('/api/reolink/video/x?authSig=1', 'http://192.168.8.228/'), 'http://192.168.8.228/api/reolink/video/x?authSig=1');
  assert.equal(absoluteUrl('https://x.y/v.mp4', 'http://h'), 'https://x.y/v.mp4');
});

import { cameraFolder, clipWhen, filePath, forCamera, keptPath, sortClips, splitMediaId, toFileClip } from '../src/recordings/folder.ts';

test('when a file was recorded, from its name or folders', () => {
  assert.deepEqual(clipWhen('Reolink/Front Door/Front Door_00_20261214150451.mp4'), { date: '2026-12-14', start: '15:04:51' });
  assert.deepEqual(clipWhen('Front/RecM01_20261214_150451_150531.mp4'), { date: '2026-12-14', start: '15:04:51' });
  assert.deepEqual(clipWhen('cam/2026-12-14_15-04-51.mp4'), { date: '2026-12-14', start: '15:04:51' });
  assert.deepEqual(clipWhen('cam/2026/12/4/150451.mp4'), { date: '2026-12-04', start: '15:04:51' });
  assert.equal(clipWhen('cam/random.mp4'), null);
});

const f = (path) => ({ title: path.split('/').pop(), media_content_id: `media-source://media_source/local/${path}`, can_play: true });
test('file clips: kept when in a Saved folder, camera matching, order', () => {
  const a = toFileClip(f('Reolink/Front Door/Saved/Front Door_00_20261214150451.mp4'));
  assert.equal(a.kept, true);
  assert.equal(a.path, 'Reolink/Front Door/Saved/Front Door_00_20261214150451.mp4');
  assert.equal(toFileClip(f('Reolink/notes.txt')), null);
  const b = toFileClip(f('Reolink/Driveway_00_20261214160000.mp4'));
  assert.deepEqual(sortClips([a, b]).map((c) => c.start), ['16:00:00', '15:04:51']);
  assert.deepEqual(forCamera([a, b], 'Driveway Fluent', false).map((c) => c.name), ['Driveway_00_20261214160000.mp4']);
  assert.equal(cameraFolder([{ title: 'Front Door', media_content_id: 'x' }, { title: 'Driveway', media_content_id: 'y' }], 'Front Door Clear').media_content_id, 'x');
  assert.deepEqual(splitMediaId('media-source://media_source/local/Reolink/a%20b.mp4'), { dir: 'local', path: 'Reolink/a b.mp4' });
  assert.equal(filePath(a, '/media'), '/media/Reolink/Front Door/Saved/Front Door_00_20261214150451.mp4');
  assert.equal(keptPath('Reolink/x.mp4', true), 'Reolink/Saved/x.mp4');
  assert.equal(keptPath('Reolink/Saved/x.mp4', false), 'Reolink/x.mp4');
});
