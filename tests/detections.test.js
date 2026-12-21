import assert from 'node:assert/strict';
import { DEFAULT_SECURITY } from '../src/security/automation.ts';
import { DEFAULT_DETECTIONS, detectAutomationId, detectionAutomation, findDetectionCameras, notifyTargets, targetName } from '../src/security/detections.ts';

const reg = [
  { entity_id: 'binary_sensor.front_door_person', platform: 'reolink', translation_key: 'person', device_id: 'dev1' },
  { entity_id: 'binary_sensor.front_door_vehicle', platform: 'reolink', translation_key: 'vehicle', device_id: 'dev1' },
  { entity_id: 'binary_sensor.front_door_pet', platform: 'reolink', translation_key: 'pet', device_id: 'dev1' },
  { entity_id: 'binary_sensor.front_door_visitor', platform: 'reolink', translation_key: 'visitor', device_id: 'dev1' },
  { entity_id: 'binary_sensor.front_door_motion', platform: 'reolink', translation_key: 'motion', device_id: 'dev1' },
  { entity_id: 'binary_sensor.kitchen_motion', platform: 'zha', translation_key: 'motion', device_id: 'dev9' },
  { entity_id: 'binary_sensor.drive_person', platform: 'reolink', translation_key: 'person', device_id: 'dev2' },
];
const names = (id) => ({ 'camera.front_door_fluent': 'Front Door Fluent', 'camera.drive_fluent': 'Drive Fluent' })[id] ?? id;
const cams = findDetectionCameras([], reg, names, (dev) => ({ dev1: 'camera.front_door_fluent', dev2: 'camera.drive_fluent' })[dev]);

test('finds Reolink detection sensors per camera, ignores other integrations', () => {
  assert.equal(cams.length, 2);
  const fd = cams.find((c) => c.key === 'dev1');
  assert.equal(fd.name, 'Front Door');
  assert.deepEqual(Object.keys(fd.sensors).sort(), ['animal', 'motion', 'person', 'vehicle', 'visitor']);
  assert.equal(fd.camera, 'camera.front_door_fluent');
});

test('without a registry, matches by name next to a camera', () => {
  const c = findDetectionCameras(['binary_sensor.porch_person', 'camera.porch_fluent', 'binary_sensor.hall_motion'], undefined, (x) => x, (stem) => `camera.${stem}_fluent`);
  assert.deepEqual(c.map((x) => x.key), ['stem:porch']);
});

const armed = { security: { ...DEFAULT_SECURITY, presence: true }, modeEntity: 'input_select.glass_house_security', people: ['person.alex'] };
test('off, no phones, or not chosen → nothing', () => {
  const fd = cams[1];
  assert.equal(detectionAutomation(DEFAULT_DETECTIONS, fd, armed), null);
  assert.equal(detectionAutomation({ ...DEFAULT_DETECTIONS, enabled: true }, fd, armed), null);
  assert.equal(detectionAutomation({ ...DEFAULT_DETECTIONS, enabled: true, targets: ['mobile_app_pixel'], cameras: ['dev2'] }, fd, armed), null);
});

test('alert: chosen kinds only, snapshot, deep link, cool-down, armed + nobody home', () => {
  const d = { ...DEFAULT_DETECTIONS, enabled: true, targets: ['mobile_app_pixel', 'mobile_app_tab'] };
  const a = detectionAutomation(d, cams.find((c) => c.key === 'dev1'), armed);
  assert.equal(a.id, 'glass_house_detect_dev1');
  assert.deepEqual(a.triggers.map((t) => t.id), ['person', 'vehicle', 'visitor']);
  assert.equal(a.triggers[0].to, 'on');
  assert.equal(a.actions.length, 3);
  assert.equal(a.actions[0].action, 'notify.mobile_app_pixel');
  assert.equal(a.actions[0].data.data.image, '/api/camera_proxy/camera.front_door_fluent');
  assert.equal(a.actions[0].data.data.clickAction, 'glasshouse://cameras?open=camera.front_door_fluent');
  assert.match(a.actions[0].data.title, /Front Door$/);
  assert.deepEqual(a.actions[2], { delay: { seconds: 60 } });
  const cond = a.conditions[0].value_template;
  assert.match(cond, /input_select\.glass_house_security/);
  assert.match(cond, /not \(states\("input_select\.glass_house_security"\) not in \["armed_home","armed_night","triggered"\] and \["person\.alex"\]/);
});

test('always (not only when armed) has no conditions', () => {
  const a = detectionAutomation({ ...DEFAULT_DETECTIONS, enabled: true, targets: ['mobile_app_pixel'], onlyWhenArmed: false, cooldown: 0 }, cams[0], armed);
  assert.deepEqual(a.conditions, []);
  assert.equal(a.actions.length, 1);
});

test('ids, targets', () => {
  assert.equal(detectAutomationId('stem:porch'), 'glass_house_detect_stem_porch');
  assert.deepEqual(notifyTargets({ notify: { mobile_app_pixel_9: {}, notify: {}, persistent_notification: {} } }), ['mobile_app_pixel_9']);
  assert.equal(targetName('mobile_app_pixel_9'), 'Pixel 9');
});

test('Haus Marks devices get one push action, Home Assistant app phones keep theirs', () => {
  const a = detectionAutomation({ ...DEFAULT_DETECTIONS, enabled: true, targets: ['haus_marks', 'mobile_app_pixel'], onlyWhenArmed: false, cooldown: 0 }, cams[0], armed);
  assert.deepEqual(
    a.actions.map((x) => x.action),
    ['rest_command.haus_marks_push', 'notify.mobile_app_pixel'],
  );
  assert.match(a.actions[0].data.messages, /\[trigger\.id\] ~ ' ' ~ '/);
  const only = detectionAutomation({ ...DEFAULT_DETECTIONS, enabled: true, targets: ['haus_marks'] }, cams[0], armed);
  assert.equal(only.actions[0].action, 'rest_command.haus_marks_push');
});
