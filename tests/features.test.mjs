import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cameraFeatures } from '../src/camera/features.ts';

const st = (id, state = 'idle', f = 0) => [id, { entity_id: id, state, attributes: { supported_features: f } }];
const wired = {
  states: Object.fromEntries([st('camera.porch_fluent', 'idle', 2), st('camera.porch_snapshots_fluent'), st('light.porch_floodlight', 'off'), st('siren.porch_siren', 'off')]),
  entityDevice: { 'camera.porch_fluent': 'd1', 'camera.porch_snapshots_fluent': 'd1', 'light.porch_floodlight': 'd1', 'siren.porch_siren': 'd1' },
  registry: [
    { entity_id: 'camera.porch_fluent', device_id: 'd1', translation_key: 'sub' },
    { entity_id: 'camera.porch_clear', device_id: 'd1', translation_key: 'main', disabled_by: 'integration' },
    { entity_id: 'number.porch_volume_speak', device_id: 'd1', translation_key: 'volume_speak' },
  ],
};

test('wired camera, talk turned on in Home Assistant', () => {
  const f = cameraFeatures({ cameraId: 'camera.porch_snapshots_fluent', stream: 'camera.porch_fluent', caps: { frontend_stream_types: ['hls', 'web_rtc'], two_way_audio: true }, ...wired });
  assert.equal(f.stream, 'camera.porch_fluent');
  assert.equal(f.listen, true);
  assert.equal(f.talk, 'ready');
  assert.equal(f.spotlight, 'light.porch_floodlight');
  assert.equal(f.siren, 'siren.porch_siren');
  assert.equal(f.disabledStream, null);
  assert.equal(f.snapshotOnly, false);
});
test('speaker but Home Assistant not offering talk: needs setup', () => {
  const f = cameraFeatures({ cameraId: 'camera.porch_fluent', stream: 'camera.porch_fluent', caps: { frontend_stream_types: ['hls'], two_way_audio: false }, ...wired });
  assert.equal(f.talk, 'setup');
});
test('no speaker, no talk', () => {
  const f = cameraFeatures({ cameraId: 'camera.porch_fluent', stream: 'camera.porch_fluent', caps: { two_way_audio: false }, ...wired, registry: wired.registry.slice(0, 2) });
  assert.equal(f.talk, 'none');
});
test('older Home Assistant without capabilities: try when there is a speaker', () => {
  assert.equal(cameraFeatures({ cameraId: 'camera.porch_fluent', stream: 'camera.porch_fluent', caps: null, ...wired }).talk, 'try');
});
test('battery camera with only snapshots: nothing to stream', () => {
  const f = cameraFeatures({
    cameraId: 'camera.yard_snapshots_fluent',
    stream: 'camera.yard_snapshots_fluent',
    caps: null,
    states: Object.fromEntries([st('camera.yard_snapshots_fluent')]),
    entityDevice: { 'camera.yard_snapshots_fluent': 'd2' },
    registry: [
      { entity_id: 'camera.yard_snapshots_fluent', device_id: 'd2' },
      { entity_id: 'sensor.yard_battery', device_id: 'd2', translation_key: 'battery_percent' },
      { entity_id: 'number.yard_volume', device_id: 'd2', translation_key: 'volume' },
    ],
  });
  assert.deepEqual([f.listen, f.talk, f.snapshotOnly, f.battery, f.disabledStream], [false, 'none', true, true, null]);
});
test('a stream Home Assistant has but turned off is offered', () => {
  const f = cameraFeatures({
    cameraId: 'camera.yard_snapshots_fluent',
    stream: 'camera.yard_snapshots_fluent',
    caps: null,
    states: Object.fromEntries([st('camera.yard_snapshots_fluent')]),
    entityDevice: { 'camera.yard_snapshots_fluent': 'd2' },
    registry: [
      { entity_id: 'camera.yard_snapshots_fluent', device_id: 'd2' },
      { entity_id: 'camera.yard_clear', device_id: 'd2', translation_key: 'main', disabled_by: 'integration' },
      { entity_id: 'camera.yard_fluent', device_id: 'd2', translation_key: 'sub', original_name: 'Fluent', disabled_by: 'user' },
    ],
  });
  assert.equal(f.disabledStream?.entity_id, 'camera.yard_fluent');
  assert.equal(f.snapshotOnly, false);
});
