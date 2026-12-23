import assert from 'node:assert/strict';
import { absoluteUrl, cameraKey, cameraNodes, clipLength, dayLabel, parseClips, parseDays, pickResolution, triggerFolders } from '../src/recordings/reolink.ts';

import { clipWhen, filePath, keptPath, sortClips, splitMediaId, toFileClip } from '../src/recordings/folder.ts';
import { ownerOfClip, ownerOfTitle } from '../src/recordings/owner.ts';

const n = (title, id) => ({ title, media_content_id: `media-source://reolink/${id}` });

test('whose folder or camera storage it is', () => {
  const cams = ['Front', 'Front Door', 'Driveway', 'Camera 1', 'Garage Left', 'Garage Right'];
  assert.equal(ownerOfTitle('Front Door', cams), 'Front Door');
  assert.equal(ownerOfTitle('front-door camera', cams), 'Front Door');
  assert.equal(ownerOfTitle('Front Door Area', cams), 'Front Door');
  assert.equal(ownerOfTitle('FrontDoor', cams), 'Front Door');
  assert.equal(ownerOfTitle('Front', cams), 'Front');
  assert.equal(ownerOfTitle('Drive', ['Drive Way', 'Garden']), 'Drive Way');
  // no camera, or it could be several
  assert.equal(ownerOfTitle('Garden', cams), null);
  assert.equal(ownerOfTitle('Garage', cams), null);
  assert.equal(ownerOfTitle('1', cams), null);
  assert.equal(ownerOfTitle('Camera 1', cams), 'Camera 1');
  assert.equal(ownerOfTitle('', cams), null);
  assert.equal(cameraNodes([n('Front Door', 'CAM|e1|0'), n('x', 'RES|e1|0')]).length, 1);
  assert.equal(cameraKey('Front-Door Camera'), 'front door');
});

test('whose file it is: its folders, then its name, never a guess', () => {
  const cams = ['Front', 'Front Door', 'Driveway', 'Camera 1'];
  const owner = (path, root = 'NAS', list = cams) => ownerOfClip({ path, name: path.split('/').pop() }, root, list);
  assert.equal(owner('NAS/Driveway/2026/12/14/RecM01_20261214_150451.mp4'), 'Driveway');
  assert.equal(owner('NAS/Reolink/Front Door/Saved/x_20261214150451.mp4'), 'Front Door');
  assert.equal(owner('NAS/2026/12/14/Front Door_00_20261214150451.mp4'), 'Front Door');
  assert.equal(owner('NAS/FrontDoor_20261214150451.mp4'), 'Front Door');
  assert.equal(owner('NAS/Camera 1_20261214150451.mp4'), 'Camera 1');
  assert.equal(owner('NAS/2026/12/14/150451.mp4'), null);
  // the chosen folder's own name says nothing about the camera
  assert.equal(owner('Driveway NAS/20261214150451.mp4', 'Driveway NAS'), null);
  // with one camera, everything is its
  assert.equal(owner('NAS/20261214150451.mp4', 'NAS', ['Porch']), 'Porch');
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

test('when a file was recorded, from its name or folders', () => {
  assert.deepEqual(clipWhen('Reolink/Front Door/Front Door_00_20261214150451.mp4'), { date: '2026-12-14', start: '15:04:51' });
  assert.deepEqual(clipWhen('Front/RecM01_20261214_150451_150531.mp4'), { date: '2026-12-14', start: '15:04:51' });
  assert.deepEqual(clipWhen('cam/2026-12-14_15-04-51.mp4'), { date: '2026-12-14', start: '15:04:51' });
  assert.deepEqual(clipWhen('cam/2026/12/4/150451.mp4'), { date: '2026-12-04', start: '15:04:51' });
  assert.equal(clipWhen('cam/random.mp4'), null);
});

const f = (path) => ({ title: path.split('/').pop(), media_content_id: `media-source://media_source/local/${path}`, can_play: true });
test('file clips: kept when in a Saved folder, order', () => {
  const a = toFileClip(f('Reolink/Front Door/Saved/Front Door_00_20261214150451.mp4'));
  assert.equal(a.kept, true);
  assert.equal(a.path, 'Reolink/Front Door/Saved/Front Door_00_20261214150451.mp4');
  assert.equal(toFileClip(f('Reolink/notes.txt')), null);
  const b = toFileClip(f('Reolink/Driveway_00_20261214160000.mp4'));
  assert.deepEqual(sortClips([a, b]).map((c) => c.start), ['16:00:00', '15:04:51']);
  assert.deepEqual(splitMediaId('media-source://media_source/local/Reolink/a%20b.mp4'), { dir: 'local', path: 'Reolink/a b.mp4' });
  assert.equal(filePath(a, '/media'), '/media/Reolink/Front Door/Saved/Front Door_00_20261214150451.mp4');
  assert.equal(keptPath('Reolink/x.mp4', true), 'Reolink/Saved/x.mp4');
  assert.equal(keptPath('Reolink/Saved/x.mp4', false), 'Reolink/x.mp4');
});
