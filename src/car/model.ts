/**
 * What the Android Auto screen shows and what a tap does. Pure (no React, no car library);
 * tested in tests/car.test.js.
 *
 * Google draws the car screens from fixed templates, and a list may show only six rows while
 * driving, so everything here fits in six: garage doors, the alarm, then locks. Homes with more
 * get one row per kind that opens its own list.
 *
 * Opening a door, unlocking and turning the alarm off ask first, because a stray tap on a car
 * screen can happen miles from home. Closing, locking and arming happen on the first tap.
 */
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';

import { ALARM_SERVICE } from '@/automation/schedules';
import { domainOf, nameOf } from '@/ha/format';
import { isGarageDoor } from '@/ha/roomDevices';
import { HELPER_ENTITY, SECURITY_MODES, type SecurityMode } from '@/security/automation';

/** the fewest list rows a car may allow while driving */
export const MAX_ROWS = 6;

export type CarIcon = 'garage' | 'lock' | 'unlock' | 'shield' | 'home' | 'moon' | 'power' | 'offline';
export type CarMenu = 'doors' | 'locks' | 'alarm';

export interface CarCall {
  domain: string;
  service: string;
  data: Record<string, unknown>;
}

export interface CarChoice {
  label: string;
  /** null = do nothing, just go back */
  call: CarCall | null;
}

export type CarAction =
  | { kind: 'call'; call: CarCall }
  | { kind: 'ask'; title: string; message: string; choices: [CarChoice, CarChoice] }
  | { kind: 'menu'; menu: CarMenu }
  | { kind: 'retry' };

export interface CarRow {
  id: string;
  /** never holds the state: a car counts a changed title as a whole new screen, and allows only a few */
  title: string;
  detail: string;
  icon: CarIcon;
  /** open, unlocked or jammed: shown in orange (the detail always says it in words too) */
  attention: boolean;
  /** null = nothing to do right now (moving, offline) */
  action: CarAction | null;
}

export interface CarHome {
  entities: HassEntities;
  isPending: (id: string) => boolean;
  /** connected right now; false = the states are the last ones we heard */
  online: boolean;
  /** the alarm panel's code, saved on the phone */
  alarmCode?: string;
}

const CANCEL: CarChoice = { label: 'Cancel', call: null };

const byName = (a: HassEntity, b: HassEntity) => nameOf(a, a.entity_id).localeCompare(nameOf(b, b.entity_id)) || a.entity_id.localeCompare(b.entity_id);

export function carDoors(entities: HassEntities): HassEntity[] {
  return Object.values(entities)
    .filter((e) => isGarageDoor(e.entity_id, e.attributes) || (domainOf(e.entity_id) === 'cover' && e.attributes.device_class === 'door'))
    .sort(byName);
}

export function carLocks(entities: HassEntities): HassEntity[] {
  return Object.values(entities)
    .filter((e) => domainOf(e.entity_id) === 'lock')
    .sort(byName);
}

/** The alarm panel, or the Haus Marks security mode for homes without one (as on the Security tab). */
export function carAlarm(entities: HassEntities): HassEntity | undefined {
  const panel = Object.keys(entities).find((id) => domainOf(id) === 'alarm_control_panel');
  return entities[panel ?? HELPER_ENTITY];
}

const isOffline = (e: HassEntity) => e.state === 'unavailable';

/** "Closed", or "Last known: Closed" while the connection is down. */
function say(home: CarHome, e: HassEntity, text: string): string {
  if (!home.online) return `Offline · last known: ${text}`;
  return home.isPending(e.entity_id) ? 'Working…' : text;
}

const ready = (home: CarHome, e: HassEntity) => home.online && !isOffline(e) && !home.isPending(e.entity_id);

export function doorRow(home: CarHome, e: HassEntity): CarRow {
  const title = nameOf(e, e.entity_id);
  const data = { entity_id: e.entity_id };
  const open: CarCall = { domain: 'cover', service: 'open_cover', data };
  const close: CarCall = { domain: 'cover', service: 'close_cover', data };
  const label = { open: 'Open', closed: 'Closed', opening: 'Opening…', closing: 'Closing…', unavailable: 'Not responding', unknown: 'Position unknown' }[e.state] ?? e.state;
  let action: CarAction | null = null;
  if (e.state === 'open') action = { kind: 'call', call: close };
  else if (e.state === 'closed') action = { kind: 'ask', title, message: `Open ${title}?`, choices: [{ label: 'Open', call: open }, CANCEL] };
  else if (e.state === 'unknown')
    // a door without a sensor: we can't tell which way a tap should go
    action = { kind: 'ask', title, message: `${title} doesn't report whether it's open.`, choices: [{ label: 'Open', call: open }, { label: 'Close', call: close }] };
  const hint = e.state === 'open' ? 'Open · tap to close' : label;
  return { id: e.entity_id, title, detail: say(home, e, home.online ? hint : label), icon: 'garage', attention: ['open', 'opening'].includes(e.state), action: ready(home, e) ? action : null };
}

export function lockRow(home: CarHome, e: HassEntity): CarRow {
  const title = nameOf(e, e.entity_id);
  const data = { entity_id: e.entity_id };
  const label = { locked: 'Locked', unlocked: 'Unlocked', locking: 'Locking…', unlocking: 'Unlocking…', jammed: 'Jammed', open: 'Open', unavailable: 'Not responding', unknown: 'State unknown' }[e.state] ?? e.state;
  const lock: CarCall = { domain: 'lock', service: 'lock', data };
  const unlock: CarCall = { domain: 'lock', service: 'unlock', data };
  let action: CarAction | null = null;
  if (e.state === 'unlocked' || e.state === 'jammed') action = { kind: 'call', call: lock };
  else if (e.state === 'locked') action = { kind: 'ask', title, message: `Unlock ${title}?`, choices: [{ label: 'Unlock', call: unlock }, CANCEL] };
  else if (e.state === 'unknown') action = { kind: 'ask', title, message: `${title} doesn't report whether it's locked.`, choices: [{ label: 'Lock', call: lock }, { label: 'Unlock', call: unlock }] };
  const hint = e.state === 'unlocked' ? 'Unlocked · tap to lock' : label;
  return {
    id: e.entity_id,
    title,
    detail: say(home, e, home.online ? hint : label),
    icon: e.state === 'locked' || e.state === 'locking' ? 'lock' : 'unlock',
    attention: ['unlocked', 'unlocking', 'jammed', 'open'].includes(e.state),
    action: ready(home, e) ? action : null,
  };
}

const MODE: Record<SecurityMode, { label: string; state: string; icon: CarIcon }> = {
  disarmed: { label: 'Off', state: 'Off', icon: 'power' },
  armed_home: { label: 'Home', state: 'On · Home', icon: 'home' },
  armed_away: { label: 'Away', state: 'On · Away', icon: 'shield' },
  armed_night: { label: 'Night', state: 'On · Night', icon: 'moon' },
};

const isHelper = (e: HassEntity) => domainOf(e.entity_id) === 'input_select';

function alarmState(e: HassEntity): string {
  return (
    MODE[e.state as SecurityMode]?.state ??
    { arming: 'Turning on…', pending: 'Waiting to turn off', disarming: 'Turning off…', triggered: 'Alarm going off', armed_vacation: 'On · Vacation', armed_custom_bypass: 'On · Custom', unavailable: 'Not responding', unknown: 'State unknown' }[e.state] ??
    e.state
  );
}

export function alarmRow(home: CarHome, e: HassEntity): CarRow {
  return {
    id: e.entity_id,
    title: isHelper(e) ? 'Security mode' : 'Alarm',
    detail: say(home, e, alarmState(e)),
    icon: 'shield',
    attention: e.state === 'triggered' || e.state === 'pending',
    action: ready(home, e) ? { kind: 'menu', menu: 'alarm' } : null,
  };
}

function alarmCall(home: CarHome, e: HassEntity, mode: SecurityMode): CarCall {
  if (isHelper(e)) return { domain: 'input_select', service: 'select_option', data: { entity_id: e.entity_id, option: mode } };
  const code = e.attributes.code_format && home.alarmCode ? { code: home.alarmCode } : {};
  return { domain: 'alarm_control_panel', service: ALARM_SERVICE[mode], data: { entity_id: e.entity_id, ...code } };
}

/** Off / Home / Away / Night, with the current one marked. */
export function alarmModeRows(home: CarHome): CarRow[] {
  const e = carAlarm(home.entities);
  if (!e) return [];
  const what = isHelper(e) ? 'security mode' : 'alarm';
  return SECURITY_MODES.map((mode) => {
    const current = e.state === mode;
    const call = alarmCall(home, e, mode);
    const action: CarAction =
      mode === 'disarmed'
        ? { kind: 'ask', title: MODE[mode].label, message: `Turn the ${what} off?`, choices: [{ label: 'Turn off', call }, CANCEL] }
        : { kind: 'call', call };
    return {
      id: mode,
      title: MODE[mode].label,
      detail: current ? say(home, e, 'On now') : ' ',
      icon: MODE[mode].icon,
      attention: false,
      action: ready(home, e) && !current ? action : null,
    };
  });
}

function groupRow(home: CarHome, menu: 'doors' | 'locks', rows: CarRow[], word: [string, string]): CarRow {
  const n = rows.filter((r) => r.attention).length;
  const text = n ? `${n} ${word[0]}` : `All ${word[1]}`;
  return {
    id: `menu:${menu}`,
    title: menu === 'doors' ? 'Garage doors and gates' : 'Locks',
    detail: home.online ? text : `Offline · last known: ${text}`,
    icon: menu === 'doors' ? 'garage' : n ? 'unlock' : 'lock',
    attention: n > 0,
    action: { kind: 'menu', menu },
  };
}

/** The first screen. */
export function homeRows(home: CarHome): CarRow[] {
  const doors = carDoors(home.entities).map((e) => doorRow(home, e));
  const locks = carLocks(home.entities).map((e) => lockRow(home, e));
  const a = carAlarm(home.entities);
  const alarm = a ? [alarmRow(home, a)] : [];
  const fits = (d: number, l: number) => d + alarm.length + l <= MAX_ROWS;
  // doors stay on the first screen the longest: they're what you want from the driveway
  const lockRows = fits(doors.length, locks.length) ? locks : [groupRow(home, 'locks', locks, ['unlocked', 'locked'])];
  const doorRows = fits(doors.length, lockRows.length) ? doors : [groupRow(home, 'doors', doors, ['open', 'closed'])];
  const rows = [...doorRows, ...alarm, ...lockRows];
  if (rows.length) return rows;
  return [{ id: 'empty', title: 'Nothing to show yet', detail: 'Garage doors, locks and the alarm in Home Assistant appear here.', icon: 'home', attention: false, action: null }];
}

export function menuRows(home: CarHome, menu: CarMenu): CarRow[] {
  if (menu === 'alarm') return alarmModeRows(home);
  return menu === 'doors' ? carDoors(home.entities).map((e) => doorRow(home, e)) : carLocks(home.entities).map((e) => lockRow(home, e));
}

export function menuTitle(home: CarHome, menu: CarMenu): string {
  if (menu === 'doors') return 'Garage doors and gates';
  if (menu === 'locks') return 'Locks';
  const e = carAlarm(home.entities);
  return e && isHelper(e) ? 'Security mode' : 'Alarm';
}

export type CarProblem = 'signed-out' | 'rejected' | 'home-only' | 'unreachable';

/** The one row shown when the house was never reached this drive. Tapping it tries again. */
export function problemRow(p: CarProblem, retrying: boolean): CarRow {
  const [title, detail] = {
    'signed-out': ['Not signed in', 'When parked, open Haus Marks on your phone and sign in.'],
    rejected: ['Signed out', 'When parked, open Haus Marks on your phone and sign in again.'],
    'home-only': ["Can't reach home", 'When parked, add your away-from-home address in Haus Marks: Settings, Home Assistant.'],
    unreachable: ["Can't reach home", 'Check your phone’s signal. Tap to try again.'],
  }[p];
  return { id: 'problem', title, detail: retrying ? 'Trying again…' : detail, icon: 'offline', attention: false, action: retrying ? null : { kind: 'retry' } };
}
