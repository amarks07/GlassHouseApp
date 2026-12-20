/// <reference types="jest" />
import type { HassEntity } from 'home-assistant-js-websocket';

import { parseAerialEntries, untarFile } from '@/aerial/feed';
import { cameraStem, findSpotlight, isSpotlight } from '@/camera/spotlight';
import { applyDemoService, createDemoEntities } from '@/ha/demo';
import { addressCandidates, explainProbe, probeHa } from '@/ha/diagnose';
import {
  brightnessPct,
  hsToHex,
  hueName,
  isOn,
  kelvinToHex,
  lightColor,
  lightSummary,
  nameOf,
  relativeTime,
  supportsBrightness,
  supportsColor,
  supportsTemp,
  weatherLabel,
} from '@/ha/format';
import { EntityStore } from '@/ha/store';
import { defaultOrder, organizeLayout, organizedSize, reorder, sizeFor } from '@/layout/organize';
import { climateStatus, fanModes, fanOptions, hvacColor, hvacLabel, hvacModes, hvacOptions, isRange, presetLabel, presetModes } from '@/widgets/climate';
import { buttonCommand, buttonIsOn, luminance, needsHold, parseServiceData, textOn } from '@/widgets/groupActions';

const ent = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity =>
  ({ entity_id, state, attributes, last_changed: '2026-01-01T00:00:00Z', last_updated: '2026-01-01T00:00:00Z', context: { id: '', parent_id: null, user_id: null } }) as HassEntity;

describe('format', () => {
  test('names and on/off', () => {
    expect(nameOf(ent('light.a', 'on', { friendly_name: 'Lamp' }))).toBe('Lamp');
    expect(nameOf(ent('light.a', 'on'), 'Fallback')).toBe('Fallback');
    expect(nameOf(undefined)).toBe('');
    expect(nameOf(ent('light.a', 'on'), null as unknown as string)).toBe('light.a');
    expect(isOn(ent('light.a', 'on'))).toBe(true);
    expect(isOn(undefined)).toBe(false);
  });

  test('brightness and capabilities', () => {
    expect(brightnessPct(undefined)).toBe(0);
    expect(brightnessPct(ent('light.a', 'off'))).toBe(0);
    expect(brightnessPct(ent('light.a', 'on'))).toBe(100);
    expect(brightnessPct(ent('light.a', 'on', { brightness: 128 }))).toBe(50);
    expect(supportsColor(undefined)).toBe(false);
    expect(supportsColor(ent('light.a', 'on', { supported_color_modes: ['xy'] }))).toBe(true);
    expect(supportsTemp(undefined)).toBe(false);
    expect(supportsTemp(ent('light.a', 'on', { supported_color_modes: ['color_temp'] }))).toBe(true);
    expect(supportsBrightness(undefined)).toBe(false);
    expect(supportsBrightness(ent('light.a', 'on', { supported_color_modes: ['onoff'] }))).toBe(false);
    expect(supportsBrightness(ent('light.a', 'on', { supported_color_modes: ['brightness'] }))).toBe(true);
  });

  test('colours', () => {
    const hues = [0, 70, 130, 190, 250, 310].map((h) => hsToHex(h, 100));
    expect(hues[0]).toBe('#ff0000');
    expect(new Set(hues).size).toBe(6);
    expect(kelvinToHex(1500)).toMatch(/^#ff/);
    expect(kelvinToHex(6500)).toMatch(/^#/);
    expect(kelvinToHex(9000)).toMatch(/ff$/);
    expect(lightColor(undefined)).toBe('#8e8e93');
    expect(lightColor(ent('light.a', 'on', { color_mode: 'color_temp', color_temp_kelvin: 2700 }))).toBe('#ffcf7a');
    expect(lightColor(ent('light.a', 'on', { color_mode: 'color_temp', color_temp_kelvin: 5000 }))).toMatch(/^#/);
    expect(lightColor(ent('light.a', 'on', { hs_color: [240, 10] }))).toMatch(/^#/);
    expect(lightColor(ent('light.a', 'on', { rgb_color: [1, 2, 3] }))).toBe('#010203');
    expect(lightColor(ent('light.a', 'on'))).toBe('#ffcf7a');
  });

  test('summaries and labels', () => {
    expect(lightSummary(undefined)).toBe('Unavailable');
    expect(lightSummary(ent('light.a', 'unavailable'))).toBe('Unavailable');
    expect(lightSummary(ent('light.a', 'off'))).toBe('Off');
    expect(lightSummary(ent('light.a', 'on', { brightness: 255, color_mode: 'color_temp', color_temp_kelvin: 3000 }))).toBe('100% · 3000K');
    expect(lightSummary(ent('light.a', 'on', { brightness: 255, color_mode: 'hs', hs_color: [200, 50] }))).toBe('100% · Blue');
    expect(lightSummary(ent('light.a', 'on', { brightness: 255 }))).toBe('100%');
    expect([0, 30, 60, 100, 180, 220, 280, 320, 350].map(hueName)).toEqual(['Red', 'Orange', 'Yellow', 'Green', 'Cyan', 'Blue', 'Purple', 'Pink', 'Red']);
    expect(weatherLabel('sunny')).toBe('Sunny');
    expect(weatherLabel('weird')).toBe('weird');
  });

  test('relative time', () => {
    const ago = (s: number) => new Date(Date.now() - s * 1000).toISOString();
    expect(relativeTime(undefined)).toBe('');
    expect(relativeTime(ago(5))).toBe('just now');
    expect(relativeTime(ago(120))).toBe('2m ago');
    expect(relativeTime(ago(7200))).toBe('2h ago');
    expect(relativeTime(ago(3 * 86400))).toBe('3d ago');
  });
});

describe('EntityStore', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('pending spinners clear on update or after 10 s', () => {
    const s = new EntityStore();
    const l = jest.fn();
    const off = s.subscribe(l);
    s.setAll({ 'light.a': ent('light.a', 'off') });
    expect(s.get(undefined)).toBeUndefined();
    expect(s.isPending(undefined)).toBe(false);
    s.markPending(['light.a', 'light.b']);
    s.markPending(['light.a']);
    expect(s.isPending('light.a')).toBe(true);
    s.patch([]);
    s.patch([{ ...ent('light.a', 'on'), last_updated: '2026-02-01T00:00:00Z' }]);
    expect(s.isPending('light.a')).toBe(false);
    expect(s.isPending('light.b')).toBe(true);
    jest.advanceTimersByTime(10_000);
    expect(s.isPending('light.b')).toBe(false);
    s.markPending(['light.a']);
    s.reset();
    expect(s.isLoaded()).toBe(false);
    off();
    expect(l).toHaveBeenCalled();
  });
});

describe('diagnose', () => {
  test('explains each kind of failure', () => {
    expect(explainProbe('http://192.168.1.5:8123', { kind: 'status', status: 401 })).toMatch(/live connection was blocked/);
    expect(explainProbe('http://192.168.1.5:8123', { kind: 'status', status: 404 })).toMatch(/HTTP 404/);
    expect(explainProbe('http://x.local:8123', { kind: 'error', message: 'Cleartext HTTP traffic not permitted' })).toMatch(/unencrypted/);
    expect(explainProbe('https://x.duckdns.org', { kind: 'error', message: 'SSL handshake failed' })).toMatch(/certificate/);
    expect(explainProbe('https://x.duckdns.org', { kind: 'timeout' })).toMatch(/port \(443\)/);
    expect(explainProbe('http://ha', { kind: 'timeout' })).toMatch(/port \(80\)/);
    expect(explainProbe('weird', { kind: 'error', message: 'nope' })).toMatch(/Couldn't open a connection to weird/);
    expect(explainProbe('http://10.0.0.2:8123', { kind: 'error', message: 'refused' })).toMatch(/same Wi-Fi/);
  });

  test('probe reports status, error and timeout', async () => {
    expect(await probeHa('http://ha/', (async () => ({ status: 401 })) as unknown as typeof fetch)).toEqual({ kind: 'status', status: 401 });
    expect(await probeHa('http://ha', (async () => Promise.reject(new Error('boom'))) as unknown as typeof fetch)).toEqual({ kind: 'error', message: 'boom' });
    expect(await probeHa('http://ha', (async () => Promise.reject('raw')) as unknown as typeof fetch)).toEqual({ kind: 'error', message: 'raw' });
    jest.useFakeTimers();
    const hang = ((_: string, init: { signal: AbortSignal }) =>
      new Promise((_r, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch;
    const p = probeHa('http://ha', hang);
    jest.advanceTimersByTime(6000);
    expect(await p).toEqual({ kind: 'timeout' });
    jest.useRealTimers();
  });

  test('address candidates', () => {
    expect(addressCandidates('  ')).toEqual([]);
    expect(addressCandidates('HTTPS://ha.example.com/')).toEqual(['https://ha.example.com']);
    expect(addressCandidates('ha.local:8123')).toEqual(['http://ha.local:8123']);
    expect(addressCandidates('192.168.1.5')).toEqual(['http://192.168.1.5:8123', 'http://192.168.1.5']);
    expect(addressCandidates('/odd')).toEqual(['http:///odd']);
  });
});

describe('demo house services', () => {
  const e = createDemoEntities();
  const first = (domain: string) => Object.keys(e).find((id) => id.startsWith(`${domain}.`))!;

  test('lights take brightness, colour, temperature and effects', () => {
    const id = 'light.kitchen';
    const on = (data: Record<string, unknown>) => applyDemoService(e, 'light', 'turn_on', { entity_id: id, ...data }).changes.find((c) => c.entity_id === id)!;
    expect(on({ brightness_pct: 50 }).attributes.brightness).toBe(128);
    expect(on({ brightness: 10 }).attributes.brightness).toBe(10);
    expect(on({ hs_color: [10, 20] }).attributes.color_mode).toBe('hs');
    expect(on({ color_temp_kelvin: 3000 }).attributes.color_mode).toBe('color_temp');
    expect(on({ effect: 'colorloop' }).attributes.effect).toBe('colorloop');
    const off = applyDemoService({ ...e, [id]: ent(id, 'off', {}) }, 'light', 'turn_on', { entity_id: id }).changes[0];
    expect(off.attributes.brightness).toBe(255);
    expect(applyDemoService(e, 'light', 'turn_off', { entity_id: id }).changes[0].state).toBe('off');
    expect(applyDemoService(e, 'light', 'toggle', { entity_id: 'light.living_room' }).changes.length).toBeGreaterThan(1);
  });

  test('everything else', () => {
    const run = (domain: string, service: string, id: string, data: Record<string, unknown> = {}) => applyDemoService(e, domain, service, { entity_id: id, ...data });
    expect(run('lock', 'lock', first('lock')).changes[0].state).toBe('locked');
    expect(run('lock', 'unlock', first('lock')).changes[0].state).toBe('unlocked');
    const cover = first('cover');
    expect(run('cover', 'open_cover', cover).later?.changes[0].state).toBe('open');
    expect(run('cover', 'close_cover', cover).changes[0].state).toBe('closing');
    expect(run('cover', 'toggle', cover).changes[0].state).toMatch(/opening|closing/);
    expect(applyDemoService({ ...e, [cover]: ent(cover, 'open') }, 'cover', 'toggle', { entity_id: cover }).changes[0].state).toBe('closing');
    const t = first('climate');
    expect(run('climate', 'set_temperature', t, { temperature: 70 }).changes[0].attributes.temperature).toBe(70);
    expect(run('climate', 'set_temperature', t, { target_temp_low: 65, target_temp_high: 75 }).changes[0].attributes.target_temp_high).toBe(75);
    for (const [m, a] of [['off', 'off'], ['cool', 'cooling'], ['fan_only', 'fan'], ['heat_cool', 'idle'], ['heat', 'heating']])
      expect(run('climate', 'set_hvac_mode', t, { hvac_mode: m }).changes[0].attributes.hvac_action).toBe(a);
    expect(run('climate', 'set_fan_mode', t, { fan_mode: 'low' }).changes[0].attributes.fan_mode).toBe('low');
    expect(run('climate', 'set_preset_mode', t, { preset_mode: 'eco' }).changes[0].attributes.preset_mode).toBe('eco');
    expect(run('scene', 'turn_on', first('scene')).changes).toHaveLength(1);
    const sw = first('switch');
    expect(run('switch', 'turn_on', sw).changes[0].state).toBe('on');
    expect(run('switch', 'turn_off', sw).changes[0].state).toBe('off');
    expect(run('switch', 'toggle', sw).changes[0].state).toMatch(/on|off/);
    expect(applyDemoService({ ...e, [sw]: ent(sw, 'on') }, 'switch', 'toggle', { entity_id: sw }).changes[0].state).toBe('off');
    const sel = first('input_select') ?? first('switch');
    expect(run('input_select', 'select_option', sel, { option: 'Movie' }).changes[0].state).toBe('Movie');
    const alarm = first('alarm_control_panel');
    expect(run('alarm_control_panel', 'alarm_disarm', alarm).changes[0].state).toBe('disarmed');
    expect(run('alarm_control_panel', 'alarm_arm_home', alarm).changes[0].state).toBe('armed_home');
    expect(run('alarm_control_panel', 'alarm_arm_away', alarm).changes[0].state).toBe('armed_away');
    expect(run('alarm_control_panel', 'alarm_arm_night', alarm).changes[0].state).toBe('armed_night');
    expect(run('fan', 'whatever', 'nope.missing').changes).toEqual([]);
    expect(applyDemoService(e, 'light', 'turn_on', {}).changes).toEqual([]);
    const noGroup = { ...e };
    delete noGroup['light.living_room'];
    expect(applyDemoService(noGroup, 'light', 'turn_on', { entity_id: 'light.kitchen' }).changes).toHaveLength(1);
    const group = e['light.living_room'];
    const members = group.attributes.entity_id as string[];
    const allOff = { ...e, ...Object.fromEntries(members.map((m) => [m, ent(m, 'off')])) };
    expect(applyDemoService(allOff, 'light', 'turn_off', { entity_id: members[0] }).changes.find((c) => c.entity_id === 'light.living_room')?.state).toBe('off');
  });
});

describe('group buttons', () => {
  test('lit, hold and commands', () => {
    expect(buttonIsOn(undefined, 'on')).toBe(false);
    expect(buttonIsOn('scene.x', 'on')).toBe(false);
    expect(buttonIsOn('script.x', 'on')).toBe(true);
    expect(buttonIsOn('script.x', 'off')).toBe(false);
    expect(buttonIsOn('light.x', 'on')).toBe(true);
    expect(needsHold({ action: 'service', entityId: 'lock.x' }, 'locked')).toBe(false);
    expect(needsHold({ action: 'entity', entityId: 'lock.x' }, 'locked')).toBe(true);
    expect(needsHold({ action: 'entity', entityId: 'cover.x' }, 'closed')).toBe(true);
    expect(needsHold({ action: 'entity', entityId: 'light.x' }, 'off')).toBe(false);
    expect(parseServiceData(' ')).toEqual({ ok: true, data: {} });
    expect(parseServiceData('[1]')).toMatchObject({ ok: false });
    expect(parseServiceData('{')).toMatchObject({ ok: false });
    expect(buttonCommand({ action: 'panel' }, undefined)).toBeNull();
    expect(buttonCommand({ action: 'service', service: 'nope' }, undefined)).toBeNull();
    expect(buttonCommand({ action: 'service' }, undefined)).toBeNull();
    expect(buttonCommand({ action: 'service', service: 'light.turn_on', data: '{' }, undefined)).toBeNull();
    expect(buttonCommand({ action: 'service', service: 'light.turn_on', entityId: 'light.a', data: '{"brightness": 1}' }, undefined)).toEqual({ domain: 'light', service: 'turn_on', data: { brightness: 1, entity_id: 'light.a' } });
    expect(buttonCommand({ action: 'service', service: 'light.turn_on', entityId: 'light.a', data: '{"entity_id": "light.b"}' }, undefined)?.data.entity_id).toBe('light.b');
    expect(buttonCommand({ action: 'entity' }, undefined)).toBeNull();
    const svc = (id: string, state?: string) => buttonCommand({ action: 'entity', entityId: id }, state)?.service;
    expect(svc('script.x')).toBe('turn_on');
    expect(svc('input_button.x')).toBe('press');
    expect(svc('lock.x', 'unlocked')).toBe('lock');
    expect(svc('cover.x', 'open')).toBe('close_cover');
    expect(svc('media_player.x')).toBe('media_play_pause');
    expect(svc('vacuum.x', 'cleaning')).toBe('return_to_base');
    expect(svc('vacuum.x', 'docked')).toBe('start');
    expect(svc('fan.x')).toBe('toggle');
    expect(buttonCommand({ action: 'entity', entityId: 'water_heater.x' }, 'on')?.domain).toBe('homeassistant');
  });

  test('contrast-aware text colour', () => {
    expect(luminance('#fff')).toBeCloseTo(1);
    expect(luminance('zzz')).toBe(0);
    expect(textOn('#ffb340')).toBe('#1c1c1e');
    expect(textOn('#1c1a52')).toBe('#fff');
  });
});

describe('climate options', () => {
  const t = ent('climate.t', 'heat_cool', { hvac_modes: ['heat', 'cool', 'heat_cool', 'fan_only', 'turbo'], fan_modes: ['low', 'jet'], preset_modes: ['eco'], target_temp_low: 65, target_temp_high: 75, hvac_action: 'idle', current_temperature: 70, current_humidity: 40 });
  test('modes and labels', () => {
    expect(hvacModes()).toEqual([]);
    expect(fanModes()).toEqual([]);
    expect(presetModes()).toEqual([]);
    expect(hvacOptions(hvacModes(t), { schedule: true, hidden: ['cool'] }).map((o) => o.value)).toEqual(['heat', 'turbo']);
    expect(hvacOptions(hvacModes(t)).find((o) => o.value === 'turbo')).toMatchObject({ label: 'Turbo', icon: 'thermo' });
    expect(fanOptions(fanModes(t), ['low'])).toEqual([{ value: 'jet', label: 'Jet', icon: 'fan' }]);
    expect(fanOptions(fanModes(t))[0].label).toBe('Low');
    expect(presetLabel('none')).toBe('None');
    expect(presetLabel(presetModes(t)[0])).toBe('Eco');
    expect(hvacColor('turbo')).toBeTruthy();
    expect(hvacLabel('turbo')).toBe('Turbo');
    expect(hvacLabel('heat')).toBe('Heat');
    expect(isRange(t)).toBe(true);
    expect(isRange(undefined)).toBe(false);
    expect(climateStatus(undefined)).toBe('');
    expect(climateStatus(t)).toBe('Idle · now 70° · 40%');
    expect(climateStatus(ent('climate.t', 'off'))).toBe('Off');
  });
});

describe('aerial feed', () => {
  test('parses every entries.json shape', () => {
    const asset = { id: 'a', accessibilityLabel: 'Hawaii', 'url-1080-H264': 'http://sylvan.apple.com/x.mov' };
    expect(parseAerialEntries({ assets: [asset] })).toEqual([{ id: 'a', label: 'Hawaii', url: 'https://sylvan.apple.com/x.mov' }]);
    expect(parseAerialEntries([{ assets: [{ ...asset, 'url-1080-H264': undefined, id: undefined, accessibilityLabel: '', localizedNameKey: 'AerialNameNewYork_Night', url: 'http://nas/x.mov' }] }])).toEqual([{ id: 'http://nas/x.mov', label: 'New York Night', url: 'http://nas/x.mov' }]);
    expect(parseAerialEntries([{}, { assets: [{ shotID: 'GMT_1', url: 'https://x' }, { shotID: 'dup', url: 'https://x' }, { url: 'ftp://no' }] }], '4k')).toHaveLength(1);
    expect(parseAerialEntries([{ assets: [{ url: 'https://y' }] }])[0].label).toBe('Aerial');
    expect(parseAerialEntries(null)).toEqual([]);
    expect(parseAerialEntries({})).toEqual([]);
  });

  test('untar finds files, including prefixed names, and skips others', () => {
    const block = (name: string, body: string, opts: { prefix?: string; type?: string; size?: string } = {}) => {
      const h = new Uint8Array(512);
      h.set(new TextEncoder().encode(name), 0);
      h.set(new TextEncoder().encode(opts.size ?? body.length.toString(8).padStart(11, '0')), 124);
      h[156] = (opts.type ?? '0').charCodeAt(0);
      if (opts.prefix) h.set(new TextEncoder().encode(opts.prefix), 345);
      const data = new Uint8Array(Math.ceil(body.length / 512) * 512);
      data.set(new TextEncoder().encode(body));
      return [h, data];
    };
    const parts = [...block('dir', '', { type: '5' }), ...block('a.txt', 'aaa'), ...block('entries.json', '{"x":1}', { prefix: 'res' }), ...block('zero', '', { size: '' })];
    const tar = new Uint8Array(parts.reduce((n, p) => n + p.length, 0) + 1024);
    let off = 0;
    for (const p of parts) {
      tar.set(p, off);
      off += p.length;
    }
    expect(new TextDecoder().decode(untarFile(tar, (n) => n === 'res/entries.json')!)).toBe('{"x":1}');
    expect(untarFile(tar, () => false)).toBeNull();
    const noType = block('t', 'x');
    noType[0][156] = 0;
    expect(untarFile(new Uint8Array([...noType[0], ...noType[1]]), () => true)).not.toBeNull();
  });
});

describe('spotlights', () => {
  test('finds the light that belongs to a camera', () => {
    const e = (id: string, name = '') => ({ entity_id: id, state: 'on', attributes: { friendly_name: name } });
    const ents = {
      'light.front_door_floodlight': e('light.front_door_floodlight'),
      'switch.front_door_siren': e('switch.front_door_siren'),
      'switch.front_door_spotlight': e('switch.front_door_spotlight'),
      'light.yard_status_light': e('light.yard_status_light', 'Yard status light'),
      gone: undefined,
    };
    expect(cameraStem('camera.front_door_fluent')).toBe('front_door');
    expect(cameraStem('nodot')).toBe('nodot');
    expect(isSpotlight(ents['light.yard_status_light'])).toBe(false);
    expect(findSpotlight('camera.front_door_fluent', ents, {})).toBe('light.front_door_floodlight');
    expect(findSpotlight('camera.front_door', ents, { 'camera.front_door': 'd', 'switch.front_door_spotlight': 'd' })).toBe('switch.front_door_spotlight');
    expect(findSpotlight('camera.front_door', ents, { 'camera.front_door': 'd' })).toBe('light.front_door_floodlight');
    expect(findSpotlight('camera.', ents, {})).toBeNull();
    expect(findSpotlight('camera.garage', ents, { 'light.front_door_floodlight': 'x' })).toBeNull();
  });
});

describe('organize', () => {
  test('sizes, order and edge cases', () => {
    expect(organizedSize('mystery', false, 2)).toEqual({ w: 1, h: 1 });
    expect(organizedSize('mystery', true, 8)).toEqual({ w: 2, h: 2 });
    expect(sizeFor({ id: 'a', type: 'light', size: { w: 20, h: 0.2 } }, 8)).toEqual({ w: 8, h: 1 });
    expect(defaultOrder([{ id: 'a', type: 'mystery' }, { id: 'b', type: 'light', priority: true }])).toEqual(['b', 'a']);
    expect(organizeLayout([], 8)).toEqual([]);
    expect(reorder(['a', 'b'], 'a', 'a')).toEqual(['a', 'b']);
    const items = organizeLayout([{ id: 'a', type: 'light' }, { id: 'b', type: 'camera', priority: true }], 8, { availableRows: 6 });
    expect(items.map((i) => i.id).sort()).toEqual(['a', 'b']);
  });
});
