import assert from 'node:assert/strict';
import { DEFAULT_SAVE_TO_FOLDER, folderOnDisk, recordSwitchByDevice, recordToFolderAutomation, recordToFolderAutomations, safeName, triggerSensors } from '../src/recordings/toFolder.ts';
import { clipWhen } from '../src/recordings/folder.ts';
import { ownerOfClip } from '../src/recordings/owner.ts';

const cam = {
  key: 'dev1',
  name: 'Front Door',
  camera: 'camera.front_door_clear',
  sensors: { person: 'binary_sensor.front_door_person', vehicle: 'binary_sensor.front_door_vehicle', motion: 'binary_sensor.front_door_motion' },
};

test('the chosen folder on disk', () => {
  assert.equal(folderOnDisk('media-source://media_source/local/NAS/Cameras', '/media'), '/media/NAS/Cameras');
  assert.equal(folderOnDisk('media-source://media_source/local/', '/media/'), '/media');
  assert.equal(folderOnDisk('media-source://media_source/local/My%20NAS', '/media'), '/media/My NAS');
  assert.equal(folderOnDisk('media-source://media_source/other/x', '/media'), null);
  assert.equal(folderOnDisk(null, '/media'), null);
});

test('safe camera names', () => {
  assert.equal(safeName('Front/Door {{ x }}'), 'Front Door x');
  assert.equal(safeName('  '), 'Camera');
});

test('records into <folder>/<camera>/<day> with a name the recordings list reads back', () => {
  const a = recordToFolderAutomation(DEFAULT_SAVE_TO_FOLDER, cam, '/media/NAS', 'switch.front_door_record');
  assert.equal(a.id, 'glass_house_record_dev1');
  assert.deepEqual(a.triggers.map((t) => t.entity_id), ['binary_sensor.front_door_person', 'binary_sensor.front_door_vehicle']);
  assert.deepEqual(a.conditions, [{ condition: 'state', entity_id: 'switch.front_door_record', state: 'on' }]);
  const step = a.actions[0].repeat.sequence[0];
  assert.equal(step.action, 'camera.record');
  assert.deepEqual(step.target, { entity_id: 'camera.front_door_clear' });
  assert.equal(step.data.duration, 30);
  assert.match(step.data.filename, /^\{\{ '\/media\/NAS\/Front Door' ~ now\(\)\.strftime\('\/%Y\/%m\/%d\/'\) ~ 'Front Door' ~ now\(\)\.strftime\('_%Y%m%d%H%M%S\.mp4'\) \}\}$/);
  assert.match(a.actions[0].repeat.until[0].value_template, /repeat\.index >= 10/);
  // what Home Assistant writes, as the recordings list sees it
  const path = 'Front Door/2026/12/20/Front Door_20261220153012.mp4';
  assert.deepEqual(clipWhen(path), { date: '2026-12-20', start: '15:30:12' });
  assert.equal(ownerOfClip({ path: `NAS/${path}`, name: path.split('/').pop() }, 'NAS', ['Front', 'Front Door', 'Driveway']), 'Front Door');
});

test('falls back to motion, and is off when there is nothing to do', () => {
  assert.deepEqual(triggerSensors({ ...DEFAULT_SAVE_TO_FOLDER, kinds: ['package'] }, cam), ['binary_sensor.front_door_motion']);
  assert.equal(recordToFolderAutomation({ ...DEFAULT_SAVE_TO_FOLDER, enabled: false }, cam, '/media'), null);
  assert.equal(recordToFolderAutomation(DEFAULT_SAVE_TO_FOLDER, cam, null), null);
  assert.equal(recordToFolderAutomation(DEFAULT_SAVE_TO_FOLDER, { ...cam, sensors: {} }, '/media'), null);
  const always = recordToFolderAutomation({ ...DEFAULT_SAVE_TO_FOLDER, followRecordSwitch: false }, cam, '/media', 'switch.x');
  assert.deepEqual(always.conditions, []);
  assert.deepEqual(recordToFolderAutomation(DEFAULT_SAVE_TO_FOLDER, cam, '/media').conditions, []);
});

test('record switches by device, and one automation per camera', () => {
  const sw = recordSwitchByDevice([
    { entity_id: 'switch.front_door_record', platform: 'reolink', translation_key: 'record', device_id: 'dev1' },
    { entity_id: 'switch.front_door_push', platform: 'reolink', translation_key: 'push_notifications', device_id: 'dev1' },
    { entity_id: 'switch.other', platform: 'zwave', translation_key: 'record', device_id: 'dev2' },
  ]);
  assert.deepEqual(sw, { dev1: 'switch.front_door_record' });
  assert.equal(recordToFolderAutomations(DEFAULT_SAVE_TO_FOLDER, [cam, { ...cam, key: 'dev2', sensors: {} }], '/media', sw).length, 1);
});
