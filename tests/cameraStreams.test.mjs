import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oneTilePerCamera, retryDelay, streamEntityFor } from '../src/widgets/cameraStreams.ts';

const reolink = (base, device, extra = {}) => [
  { id: `camera.${base}_fluent`, device, stream: true, available: true, ...extra.fluent },
  { id: `camera.${base}_clear`, device, stream: true, available: true, ...extra.clear },
  { id: `camera.${base}_snapshots_fluent`, device, stream: false, available: true },
  { id: `camera.${base}_snapshots_clear`, device, stream: false, available: true },
];

test('tiles stream Fluent, full screen streams Clear, from any entity of the camera', () => {
  const cams = reolink('front_door', 'd1');
  assert.equal(streamEntityFor('camera.front_door_clear', cams, 'fluent'), 'camera.front_door_fluent');
  assert.equal(streamEntityFor('camera.front_door_snapshots_clear', cams, 'fluent'), 'camera.front_door_fluent');
  assert.equal(streamEntityFor('camera.front_door_snapshots_fluent', cams, 'clear'), 'camera.front_door_clear');
});
test('falls back to whatever streams when the wanted quality is off', () => {
  const cams = reolink('drive', 'd2', { clear: { available: false } });
  assert.equal(streamEntityFor('camera.drive_fluent', cams, 'clear'), 'camera.drive_fluent');
  assert.equal(streamEntityFor('camera.lonely', [{ id: 'camera.lonely', stream: false, available: true }], 'fluent'), 'camera.lonely');
});
test('without device info, siblings are matched by name', () => {
  const cams = reolink('porch', undefined);
  assert.equal(streamEntityFor('camera.porch_snapshots_clear', cams, 'fluent'), 'camera.porch_fluent');
  assert.equal(streamEntityFor('camera.garden', [{ id: 'camera.garden', stream: true, available: true }, ...cams], 'fluent'), 'camera.garden');
});
test('one tile per physical camera, live entity preferred', () => {
  const cams = [...reolink('front_door', 'd1'), ...reolink('drive', 'd2'), { id: 'camera.doorbell', device: 'd3', stream: true, available: true }];
  const ids = ['camera.drive_snapshots_clear', 'camera.front_door_clear', 'camera.doorbell', 'camera.front_door_fluent', 'camera.drive_fluent'];
  assert.deepEqual(oneTilePerCamera(ids, cams), ['camera.drive_fluent', 'camera.front_door_fluent', 'camera.doorbell']);
});
test('retry backs off and caps at 30s', () => {
  assert.equal(retryDelay(0), 3000);
  assert.equal(retryDelay(10), 30000);
});
