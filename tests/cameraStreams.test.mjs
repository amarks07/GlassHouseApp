import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retryDelay, streamEntityFor } from '../src/widgets/cameraStreams.ts';

const have = (ids) => (id) => ids.includes(id);
test('tiles switch a Clear camera to its Fluent sibling when it exists', () => {
  assert.equal(streamEntityFor('camera.front_door_clear', have(['camera.front_door_fluent']), 'fluent'), 'camera.front_door_fluent');
  assert.equal(streamEntityFor('camera.front_door_clear', have([]), 'fluent'), 'camera.front_door_clear');
});
test('full screen prefers Clear', () => {
  assert.equal(streamEntityFor('camera.drive_fluent', have(['camera.drive_clear']), 'clear'), 'camera.drive_clear');
});
test('non-Reolink names are untouched', () => {
  assert.equal(streamEntityFor('camera.porch', have(['camera.porch_fluent']), 'fluent'), 'camera.porch');
});
test('retry backs off and caps at 30s', () => {
  assert.equal(retryDelay(0), 3000);
  assert.equal(retryDelay(1), 6000);
  assert.equal(retryDelay(10), 30000);
});
