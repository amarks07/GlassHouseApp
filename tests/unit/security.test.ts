/// <reference types="jest" />
import { parseManifest, serviceAllowed } from '@/apps/manifest';
import { iconForMdi } from '@/apps/haPanels';
import { dayProfile, describeAction, modeLabel, nextRun, nightPlanFrom, nightSchedules, parseTime, toAutomation, type Schedule } from '@/automation/schedules';
import { alertStates, cameraStatus, DEFAULT_SECURITY, findReolinkSwitches, lockAutomation, presenceAutomation, scheduleGuard } from '@/security/automation';
import { DEFAULT_DETECTIONS, detectionAutomation, findDetectionCameras, targetName } from '@/security/detections';

describe('security automation', () => {
  test('reolink switches without a known suffix keep their own id as the camera', () => {
    expect(findReolinkSwitches([], [{ entity_id: 'switch.cam_weird', platform: 'reolink', translation_key: 'record' }])).toEqual([{ entityId: 'switch.cam_weird', kind: 'record', camera: 'switch.cam_weird' }]);
  });

  test('alert states, locks, presence and guards', () => {
    expect(alertStates(['disarmed'])).toEqual(['disarmed']);
    const prefs = { ...DEFAULT_SECURITY, lockOnArm: true, alertModes: ['disarmed' as const] };
    expect((lockAutomation(prefs, 'alarm_control_panel.a', ['lock.a'])!.triggers as { to: string[] }[])[0].to).toEqual(['armed_home', 'armed_away', 'armed_night']);
    const p = presenceAutomation({ ...DEFAULT_SECURITY, presence: true, onArrive: 'keep', leaveDelay: 0 }, 'alarm_control_panel.a', ['person.a'])!;
    expect((p.triggers as Record<string, unknown>[])[1].for).toBeUndefined();
    expect(presenceAutomation({ ...DEFAULT_SECURITY, presence: true, onLeave: 'keep' }, 'alarm_control_panel.a', ['person.a'])).not.toBeNull();
    expect(presenceAutomation({ ...DEFAULT_SECURITY, presence: true, onArrive: 'keep', onLeave: 'keep' }, 'x', ['person.a'])).toBeNull();
    expect(scheduleGuard(undefined, [])).toBeUndefined();
  });

  test('camera status explains why', () => {
    const on = { ...DEFAULT_SECURITY, presence: true };
    const ppl = (...s: string[]) => s.map((state, i) => ({ id: `person.${i}`, name: `P${i}`, state }));
    expect(cameraStatus(on, 'armed_away', ppl('home', 'home')).reason).toBe('P0 and P1 are home');
    expect(cameraStatus(on, 'armed_away', ppl('home', 'home', 'home')).reason).toBe('3 people are home');
    expect(cameraStatus(on, 'armed_away', ppl('not_home')).reason).toBe('Everyone is away · Alarm is Away');
    expect(cameraStatus(DEFAULT_SECURITY, undefined, []).reason).toBe('Alarm is unknown');
    expect(cameraStatus(DEFAULT_SECURITY, 'custom', [], 'Mode').reason).toBe('Mode is custom');
  });
});

describe('detections', () => {
  test('registry grouping, unnamed cameras and empty kinds', () => {
    const reg = [
      { entity_id: 'binary_sensor.front_person', platform: 'reolink', translation_key: 'person', device_id: null },
      { entity_id: 'binary_sensor.front_person_2', platform: 'reolink', translation_key: 'person', device_id: null },
      { entity_id: 'binary_sensor.odd', platform: 'reolink', translation_key: 'vehicle', device_id: 'd1' },
      { entity_id: 'binary_sensor.no_key', platform: 'reolink', translation_key: null },
      { entity_id: 'binary_sensor.unknown_key', platform: 'reolink', translation_key: 'sleep' },
      { entity_id: 'binary_sensor.lost', platform: 'reolink', translation_key: 'motion', device_id: 'gone' },
    ];
    const cams = findDetectionCameras([], reg as never, () => '', (k) => (k === 'gone' ? undefined : `camera.${k}`));
    expect(cams.map((c) => c.name)).toEqual(['binary_sensor.front_person_2', 'binary_sensor.odd', 'front']);
    const cam = { key: 'k', name: 'n', camera: 'camera.k', sensors: { person: 'binary_sensor.p' } };
    expect(detectionAutomation({ ...DEFAULT_DETECTIONS, enabled: true, targets: ['notify.x'], kinds: ['vehicle'] }, cam, { security: DEFAULT_SECURITY, modeEntity: '', people: [] })).toBeNull();
    expect(targetName('mobile_app_pixel__8')).toBe('Pixel  8');
  });
});

describe('schedules', () => {
  const s = (over: Partial<Schedule>): Schedule => ({ id: 'x', kind: 'climate', entityId: 'climate.t', enabled: true, time: '07:00', days: [], ...over });
  test('parsing and labels', () => {
    expect(parseTime('ab:cd')).toEqual({ h: 0, m: 0 });
    expect(describeAction(s({ kind: 'alarm' }))).toBe('');
    expect(describeAction(s({ kind: 'alarm', alarm: { mode: 'disarmed' } }))).toBe('Turn alarm off');
    expect(describeAction(s({ climate: undefined }))).toBe('');
    expect(describeAction(s({ climate: { hvacMode: 'off' } }))).toBe('Off');
    expect(describeAction(s({ climate: { hvacMode: 'heat', temperature: 70 } }), '°F')).toBe('Heat · 70°F');
    expect(modeLabel('turbo')).toBe('turbo');
  });

  test('automations for every action', () => {
    const acts = (x: Schedule) => (toAutomation(x).actions as { action: string }[]).map((a) => a.action);
    expect(acts(s({ climate: { hvacMode: 'off', temperature: 60 } }))).toEqual(['climate.set_hvac_mode']);
    expect(acts(s({ climate: { temperature: 60 } }))).toEqual(['climate.set_temperature']);
    expect(acts(s({ kind: 'alarm', entityId: 'alarm_control_panel.a', alarm: { mode: 'armed_away', code: '1234' } }))).toEqual(['alarm_control_panel.alarm_arm_away']);
    expect(acts(s({ kind: 'alarm', entityId: 'alarm_control_panel.a' }))).toEqual([]);
    expect(nextRun(s({ days: [9] }), new Date())).toBeNull();
  });

  test('day profile with a gap at midnight, night plans', () => {
    const list = [s({ id: 'a', time: '00:00' }), s({ id: 'b', time: '08:00' })];
    expect(dayProfile(list, 1).map((x) => x.schedule?.id)).toEqual(['a', 'b']);
    const [start, end] = nightSchedules('alarm_control_panel.a', { enabled: true, start: '22:00', end: '06:00', days: [1], morning: 'disarmed', code: '1' });
    expect(end.days).toEqual([2]);
    expect(nightPlanFrom([start, end])).toMatchObject({ morning: 'disarmed', code: '1' });
    const [s2, e2] = nightSchedules('a', { enabled: true, start: '01:00', end: '06:00', days: [1], morning: 'armed_home' });
    expect(e2.days).toEqual([1]);
    expect(nightPlanFrom([s2, e2]).morning).toBe('armed_home');
  });
});

describe('app manifests', () => {
  test('validation errors and defaults', () => {
    const bad = parseManifest({ name: 'x'.repeat(41), modes: ['widget'], widget: { sizes: [[1, 2]] }, permissions: { entities: [1], services: [2] } }, 'https://a/');
    expect(bad.ok).toBe(false);
    expect(parseManifest(null).ok).toBe(false);
    const ok = parseManifest({ manifestVersion: 1, id: 'x.y', name: 'X', version: '1', entry: 'https://a/index.html', modes: ['widget', 'tab'], widget: { url: 'w.html', sizes: 'no' }, color: '#123456' }, 'https://a/');
    expect(ok).toMatchObject({ ok: true });
    const pasted = parseManifest({ manifestVersion: 1, id: 'x.y', name: 'X', version: '1', entry: 'https://a/index.html', modes: ['widget'], widget: { url: 'w.html' } });
    expect(pasted.ok).toBe(false);
    expect(serviceAllowed({ permissions: { entities: ['light.*'], services: ['light.turn_on'], cameras: [] } } as never, 'light', 'turn_on', { entity_id: ['light.a'] })).toEqual({ ok: true });
    expect(serviceAllowed({ permissions: { entities: ['light.*'], services: ['light.turn_on'], cameras: [] } } as never, 'light', 'turn_on')).toMatchObject({ ok: false });
  });
});

test('panel icons', () => {
  expect(['mdi:calendar', 'mdi:format-list-checks', 'mdi:play', 'mdi:cog', 'mdi:shield-lock', 'mdi:zzz'].map(iconForMdi)).toEqual(['calendar', 'tabs', 'play', 'settings', 'shield', 'external']);
});
