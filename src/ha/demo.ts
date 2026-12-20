import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';

import type { Area } from './store';

/** A small fake house so the app is fully usable without a Home Assistant server. */

const now = () => new Date().toISOString();

function entity(entity_id: string, state: string, attributes: Record<string, unknown>): HassEntity {
  return {
    entity_id,
    state,
    attributes: attributes as HassEntity['attributes'],
    last_changed: now(),
    last_updated: now(),
    context: { id: entity_id, parent_id: null, user_id: null },
  };
}

const colorLight = {
  supported_color_modes: ['hs', 'color_temp'],
  min_color_temp_kelvin: 2000,
  max_color_temp_kelvin: 6500,
  effect_list: ['Candle', 'Colorloop', 'Sunrise'],
};

export const demoAreas: Area[] = [
  { area_id: 'living_room', name: 'Living Room' },
  { area_id: 'kitchen', name: 'Kitchen' },
  { area_id: 'hallway', name: 'Hallway' },
  { area_id: 'office', name: 'Office' },
  { area_id: 'garage', name: 'Garage' },
  { area_id: 'outside', name: 'Outside' },
];

export const demoEntityAreas: Record<string, string> = {
  'light.living_room': 'living_room',
  'light.floor_lamp': 'living_room',
  'light.ceiling': 'living_room',
  'light.tv_backlight': 'living_room',
  'climate.thermostat': 'living_room',
  'light.kitchen': 'kitchen',
  'light.hallway': 'hallway',
  'light.office': 'office',
  'light.porch': 'outside',
  'lock.front_door': 'outside',
  'lock.back_door': 'outside',
  'camera.front_door': 'outside',
  'camera.driveway': 'outside',
  'camera.backyard': 'outside',
  'camera.garage': 'garage',
  'cover.garage_door': 'garage',
  'cover.garage_door_2': 'garage',
  'switch.coffee_maker_plug': 'kitchen',
  'switch.garage_freezer_plug': 'garage',
  'switch.shop_door_relay': 'garage',
  'binary_sensor.shop_door_contact': 'garage',
  'switch.side_gate_open': 'outside',
  'switch.side_gate_close': 'outside',
  'binary_sensor.side_gate_closed': 'outside',
};

export function createDemoEntities(): HassEntities {
  const list: HassEntity[] = [
    entity('light.floor_lamp', 'on', { ...colorLight, friendly_name: 'Floor lamp', brightness: 204, color_mode: 'color_temp', color_temp_kelvin: 2700, hs_color: [35, 60] }),
    entity('light.ceiling', 'on', { ...colorLight, friendly_name: 'Ceiling', brightness: 204, color_mode: 'color_temp', color_temp_kelvin: 2700, hs_color: [35, 60] }),
    entity('light.tv_backlight', 'on', { ...colorLight, friendly_name: 'TV backlight', brightness: 102, color_mode: 'hs', hs_color: [285, 70] }),
    entity('light.living_room', 'on', { ...colorLight, friendly_name: 'Living Room', brightness: 170, color_mode: 'color_temp', color_temp_kelvin: 2700, entity_id: ['light.floor_lamp', 'light.ceiling', 'light.tv_backlight'] }),
    entity('light.kitchen', 'on', { ...colorLight, friendly_name: 'Kitchen', brightness: 255, color_mode: 'color_temp', color_temp_kelvin: 4000 }),
    entity('light.hallway', 'off', { ...colorLight, friendly_name: 'Hallway' }),
    entity('light.office', 'on', { ...colorLight, friendly_name: 'Office', brightness: 115, color_mode: 'color_temp', color_temp_kelvin: 5000 }),
    entity('light.porch', 'on', { supported_color_modes: ['brightness'], friendly_name: 'Porch', brightness: 153, color_mode: 'brightness' }),
    entity('lock.front_door', 'locked', { friendly_name: 'Front Door', battery_level: 92 }),
    entity('lock.back_door', 'unlocked', { friendly_name: 'Back Door', battery_level: 78 }),
    entity('cover.garage_door', 'closed', { friendly_name: 'Garage', device_class: 'garage' }),
    entity('cover.garage_door_2', 'closed', { friendly_name: 'Shop Garage', device_class: 'garage' }),
    entity('calendar.family', 'off', { friendly_name: 'Family', supported_features: 7 }),
    entity('calendar.alex', 'off', { friendly_name: 'alex@gmail.com', supported_features: 7 }),
    entity('calendar.sam', 'off', { friendly_name: 'sam@gmail.com', supported_features: 7 }),
    entity('zone.home', '0', { friendly_name: 'Home', latitude: 40.7128, longitude: -74.006, radius: 100, icon: 'mdi:home' }),
    entity('climate.thermostat', 'heat', { friendly_name: 'Thermostat', temperature: 68, current_temperature: 66, hvac_action: 'heating', hvac_modes: ['off', 'heat', 'cool', 'heat_cool', 'fan_only'], fan_modes: ['auto', 'on', 'off'], fan_mode: 'auto', preset_modes: ['none', 'home', 'away', 'eco', 'sleep'], preset_mode: 'home', current_humidity: 41, target_temp_low: 66, target_temp_high: 74, min_temp: 50, max_temp: 90, target_temp_step: 1, temperature_unit: '°F' }),
    entity('weather.home', 'partlycloudy', { friendly_name: 'Home', temperature: 34, temperature_unit: '°F', humidity: 61, forecast_high: 39, forecast_low: 24 }),
    entity('camera.front_door', 'streaming', { friendly_name: 'Front Door', demo_scene: 'front' }),
    entity('camera.driveway', 'streaming', { friendly_name: 'Driveway', demo_scene: 'drive' }),
    entity('camera.backyard', 'streaming', { friendly_name: 'Backyard', demo_scene: 'back' }),
    entity('camera.garage', 'idle', { friendly_name: 'Garage', demo_scene: 'garage' }),
    entity('scene.morning', 'scening', { friendly_name: 'Morning', icon: 'sun' }),
    entity('scene.movie', 'scening', { friendly_name: 'Movie', icon: 'film' }),
    entity('scene.away', 'scening', { friendly_name: 'Away', icon: 'home' }),
    entity('scene.bedtime', 'scening', { friendly_name: 'Bedtime', icon: 'moon' }),
    entity('alarm_control_panel.home', 'armed_home', { friendly_name: 'Alarm' }),
    // people whose phones run the Home Assistant app
    entity('person.alex', 'home', { friendly_name: 'Alex', source: 'device_tracker.alex_phone' }),
    entity('person.sam', 'not_home', { friendly_name: 'Sam', source: 'device_tracker.sam_phone' }),
    // Reolink's per-camera recording / push switches
    ...['front_door', 'driveway', 'backyard', 'garage'].flatMap((c) => {
      const name = c.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
      return [
        entity(`switch.${c}_record`, 'on', { friendly_name: `${name} Record`, icon: 'mdi:record-rec' }),
        entity(`switch.${c}_push_notifications`, 'on', { friendly_name: `${name} Push notifications`, icon: 'mdi:message-badge' }),
      ];
    }),
    entity('event.front_doorbell', new Date(Date.now() - 5 * 3600e3).toISOString(), { friendly_name: 'Front Doorbell', device_class: 'doorbell', event_type: 'ring', event_types: ['ring'] }),
    // a smart plug, for on / off schedules from its menu
    entity('switch.coffee_maker_plug', 'off', { friendly_name: 'Coffee Maker Plug', device_class: 'outlet' }),
    entity('switch.garage_freezer_plug', 'on', { friendly_name: 'Freezer Plug', device_class: 'outlet' }),
    // a garage door and a gate wired to Z-Wave relays, with contact sensors (Settings → Doors & gates)
    entity('switch.shop_door_relay', 'off', { friendly_name: 'Shop Door Relay', icon: 'mdi:electric-switch' }),
    entity('binary_sensor.shop_door_contact', 'off', { friendly_name: 'Shop Door Contact', device_class: 'garage_door' }),
    entity('switch.side_gate_open', 'off', { friendly_name: 'Side Gate Open Relay' }),
    entity('switch.side_gate_close', 'off', { friendly_name: 'Side Gate Close Relay' }),
    entity('binary_sensor.side_gate_closed', 'on', { friendly_name: 'Side Gate Closed', device_class: 'opening' }),
    entity('binary_sensor.porch_motion', 'off', { friendly_name: 'Porch Motion', device_class: 'motion' }),
    entity('binary_sensor.hallway_presence', 'off', { friendly_name: 'Hallway Presence', device_class: 'occupancy' }),
    entity('sensor.washer_status', 'running', { friendly_name: 'Washer', options: ['idle', 'running', 'rinsing', 'complete'] }),
    entity('sensor.hub_last_recognized_face', 'unknown', { friendly_name: 'Hub camera last recognized face', icon: 'mdi:face-recognition' }),
    entity('sensor.indoor_temperature', '68', { friendly_name: 'Inside', unit_of_measurement: '°F', device_class: 'temperature' }),
  ];
  return Object.fromEntries(list.map((e) => [e.entity_id, e]));
}

type Data = Record<string, unknown>;

function setLight(e: HassEntity, on: boolean, data: Data): HassEntity {
  const a = { ...e.attributes } as Record<string, unknown>;
  if (on) {
    if (typeof data.brightness_pct === 'number') a.brightness = Math.round((data.brightness_pct / 100) * 255);
    else if (typeof data.brightness === 'number') a.brightness = data.brightness;
    else if (typeof a.brightness !== 'number') a.brightness = 255;
    if (Array.isArray(data.hs_color)) {
      a.hs_color = data.hs_color;
      a.color_mode = 'hs';
    }
    if (typeof data.color_temp_kelvin === 'number') {
      a.color_temp_kelvin = data.color_temp_kelvin;
      a.color_mode = 'color_temp';
    }
    if (typeof data.effect === 'string') a.effect = data.effect;
  }
  return { ...e, state: on ? 'on' : 'off', attributes: a as HassEntity['attributes'], last_changed: now(), last_updated: now() };
}

/**
 * Apply a Home Assistant service call to the demo entities.
 * Returns the changed entities plus optional delayed updates (e.g. a garage door finishing).
 */
export function applyDemoService(
  entities: HassEntities,
  domain: string,
  service: string,
  data: Data,
): { changes: HassEntity[]; later?: { delay: number; changes: HassEntity[] } } {
  const ids = ([] as string[]).concat((data.entity_id as string | string[]) ?? []);
  const changes: HassEntity[] = [];
  let later: { delay: number; changes: HassEntity[] } | undefined;

  const expand = (id: string): string[] => {
    const members = entities[id]?.attributes?.entity_id;
    return Array.isArray(members) ? [id, ...members] : [id];
  };

  for (const id of ids.flatMap(expand)) {
    const e = entities[id];
    if (!e) continue;
    const touch = (state: string, attrs: Data = {}) =>
      changes.push({ ...e, state, attributes: { ...e.attributes, ...attrs }, last_changed: now(), last_updated: now() });

    switch (`${domain}.${service}`) {
      case 'light.turn_on':
        changes.push(setLight(e, true, data));
        break;
      case 'light.turn_off':
        changes.push(setLight(e, false, data));
        break;
      case 'light.toggle':
        changes.push(setLight(e, e.state !== 'on', data));
        break;
      case 'lock.lock':
        touch('locked');
        break;
      case 'lock.unlock':
        touch('unlocked');
        break;
      case 'cover.open_cover':
      case 'cover.close_cover':
      case 'cover.toggle': {
        const opening = service === 'open_cover' || (service === 'toggle' && e.state !== 'open' && e.state !== 'opening');
        touch(opening ? 'opening' : 'closing');
        // several doors at once each finish (don't let the last one replace the others)
        later = { delay: 3000, changes: [...(later?.changes ?? []), { ...e, state: opening ? 'open' : 'closed', last_changed: now(), last_updated: now() }] };
        break;
      }
      case 'climate.set_temperature':
        touch(e.state, data.target_temp_low !== undefined ? { target_temp_low: data.target_temp_low, target_temp_high: data.target_temp_high } : { temperature: data.temperature });
        break;
      case 'climate.set_hvac_mode': {
        const m = String(data.hvac_mode);
        const action = m === 'off' ? 'off' : m === 'cool' ? 'cooling' : m === 'fan_only' ? 'fan' : m === 'heat_cool' ? 'idle' : 'heating';
        touch(m, { hvac_action: action });
        break;
      }
      case 'climate.set_fan_mode':
        touch(e.state, { fan_mode: data.fan_mode });
        break;
      case 'climate.set_preset_mode':
        touch(e.state, { preset_mode: data.preset_mode });
        break;
      case 'scene.turn_on':
        touch(now());
        break;
      case 'switch.turn_on':
        touch('on');
        break;
      case 'switch.turn_off':
        touch('off');
        break;
      case 'switch.toggle':
        touch(e.state === 'on' ? 'off' : 'on');
        break;
      case 'input_select.select_option':
        touch(String(data.option));
        break;
      case 'alarm_control_panel.alarm_disarm':
        touch('disarmed');
        break;
      case 'alarm_control_panel.alarm_arm_home':
        touch('armed_home');
        break;
      case 'alarm_control_panel.alarm_arm_away':
        touch('armed_away');
        break;
      case 'alarm_control_panel.alarm_arm_night':
        touch('armed_night');
        break;
    }
  }

  // keep the demo light group in sync with its members
  const group = entities['light.living_room'];
  if (group && changes.some((c) => (group.attributes.entity_id as string[]).includes(c.entity_id))) {
    const members = (group.attributes.entity_id as string[]).map(
      (m) => changes.find((c) => c.entity_id === m) ?? entities[m],
    );
    const on = members.filter((m) => m.state === 'on');
    const avg = on.length ? Math.round(on.reduce((s, m) => s + (Number(m.attributes.brightness) || 0), 0) / on.length) : 0;
    const existing = changes.findIndex((c) => c.entity_id === group.entity_id);
    const updated = { ...(existing >= 0 ? changes[existing] : group) };
    updated.state = on.length ? 'on' : 'off';
    updated.attributes = { ...updated.attributes, brightness: avg };
    if (existing >= 0) changes[existing] = updated;
    else changes.push(updated);
  }

  return { changes, later };
}
