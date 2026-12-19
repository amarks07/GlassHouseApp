import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPushToken, jinjaString, routeFor, pushAction, pushDeviceName, pushDevices, pushHelperName, PUSH_YAML } from '../src/push/push.ts';

test('helper names make clean entity ids', () => {
  assert.equal(pushHelperName("Adam's Pixel 9"), 'Haus Marks push Adam s Pixel 9');
  assert.equal(pushHelperName('  '), 'Haus Marks push device');
});
test('tokens', () => {
  assert.equal(isPushToken('ExponentPushToken[abc123]'), true);
  assert.equal(isPushToken('ExpoPushToken[abc123]'), true);
  assert.equal(isPushToken(''), false);
  assert.equal(isPushToken('unknown'), false);
});
test('devices from entity ids', () => {
  assert.deepEqual(pushDevices(['input_text.haus_marks_push_pixel_9', 'input_text.other', 'light.x']), ['input_text.haus_marks_push_pixel_9']);
  assert.equal(pushDeviceName('input_text.haus_marks_push_galaxy_tab'), 'Galaxy Tab');
});
test('the push action reads every device at run time', () => {
  const a = pushAction({ title: "'Person at ' ~ 'Porch'", body: jinjaString("It's 5 PM"), link: 'glasshouse://cameras?open=camera.porch', tag: 'porch' });
  assert.equal(a.action, 'rest_command.haus_marks_push');
  const m = a.data.messages;
  assert.match(m, /states\.input_text if s\.object_id\.startswith\('haus_marks_push_'\)/);
  assert.match(m, /'title': 'Person at ' ~ 'Porch'/);
  assert.match(m, /'body': 'It\\'s 5 PM'/);
  assert.match(m, /'channelId': 'camera-alerts'/);
  assert.match(m, /'data': \{'url': "glasshouse:\/\/cameras\?open=camera\.porch", 'tag': "porch"\}/);
  assert.match(m, /\{\{ ns\.m \}\}$/);
});
test('yaml posts to Expo', () => {
  assert.match(PUSH_YAML, /^rest_command:\n  haus_marks_push:\n    url: https:\/\/exp\.host\/--\/api\/v2\/push\/send/);
  assert.match(PUSH_YAML, /payload: "\{\{ messages \| to_json \}\}"/);
});
test('notification links become app routes', () => {
  assert.equal(routeFor('glasshouse://cameras?open=camera.porch'), '/cameras?open=camera.porch');
  assert.equal(routeFor('hausmarks://security'), '/security');
  assert.equal(routeFor(''), null);
  assert.equal(routeFor(undefined), null);
});
