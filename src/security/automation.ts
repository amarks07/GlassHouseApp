/**
 * Cameras + alarm + presence, saved to Home Assistant as automations so they keep running
 * when the hub is asleep or off. Pure: builds the automation configs and works out what the
 * cameras should be doing right now. Tested in tests/security.test.mjs.
 *
 * The model, in one line:
 *   camera alerts on  =  the security mode is one of the "alerts on" modes
 *                        AND (phone locations are off OR nobody is home
 *                             OR the mode is Home / Night, which are meant for people at home)
 *
 * "Camera alerts" are Reolink's per-camera Record and Push notifications switches (and the
 * NVR's, if there is one). The cameras themselves keep streaming, so live view still works.
 *
 * The security mode is the alarm panel when there is one, or a Haus Marks helper
 * (input_select.glass_house_security) for homes that only have cameras. It is set by hand on
 * the Security tab, by schedules, and — with phone locations on — by people arriving/leaving.
 */

export type SecurityMode = 'disarmed' | 'armed_home' | 'armed_away' | 'armed_night';
export const SECURITY_MODES: SecurityMode[] = ['disarmed', 'armed_home', 'armed_away', 'armed_night'];

/** Creation name: Home Assistant makes input_select.glass_house_security from it (renamed after). */
export const HELPER_NAME = 'Glass House security';
export const HELPER_TITLE = 'Haus Marks security';
export const HELPER_ENTITY = 'input_select.glass_house_security';
export const CAMERA_AUTOMATION_ID = 'glass_house_camera_alerts';
export const PRESENCE_AUTOMATION_ID = 'glass_house_presence';
export const LOCK_AUTOMATION_ID = 'glass_house_lock_on_arm';
export const CLOSE_AUTOMATION_ID = 'glass_house_close_on_arm';

export type SwitchKind = 'record' | 'push';

export interface SecurityPrefs {
  /** turn Reolink recording / push on and off with the security mode */
  camerasFollow: boolean;
  /** modes in which camera alerts are on */
  alertModes: SecurityMode[];
  /** the record / push switches to control; null = every one found */
  switches: string[] | null;
  /** use the Home Assistant app's phone locations */
  presence: boolean;
  /** person.* / device_tracker.* entities; empty = every person */
  people: string[];
  /** what to do with the security mode when the first person gets home / the last one leaves */
  onArrive: SecurityMode | 'keep';
  onLeave: SecurityMode | 'keep';
  /** minutes everyone must be gone before "everyone left" counts (GPS can wobble) */
  leaveDelay: number;
  /** for alarm panels that need a code to arm/disarm */
  code?: string;
  /** lock doors when the mode becomes one of the "on" modes */
  lockOnArm: boolean;
  /** the locks to lock; null = every lock */
  locks: string[] | null;
  /** close garage doors and gates that are open when the mode becomes one of `closeModes` */
  closeOnArm?: boolean;
  closeModes?: SecurityMode[];
  /** the doors to close; null = every garage door and gate */
  closeDoors?: string[] | null;
}

export const DEFAULT_SECURITY: SecurityPrefs = {
  camerasFollow: false,
  alertModes: ['armed_away', 'armed_night'],
  switches: null,
  presence: false,
  people: [],
  onArrive: 'disarmed',
  onLeave: 'armed_away',
  leaveDelay: 5,
  lockOnArm: false,
  locks: null,
  closeOnArm: false,
  closeModes: ['armed_away', 'armed_night'],
  closeDoors: null,
};

export const DEFAULT_CLOSE_MODES: SecurityMode[] = ['armed_away', 'armed_night'];

export interface ReolinkSwitch {
  entityId: string;
  kind: SwitchKind;
  /** groups a camera's switches together, e.g. "switch.front_door" */
  camera: string;
}

const SUFFIX: Record<SwitchKind, string[]> = {
  record: ['_record'],
  push: ['_push_notifications', '_push'],
};

/**
 * Which switches are Reolink record / push switches. Uses the entity registry's platform and
 * translation key when available, and falls back to the entity id (demo, or no registry).
 */
export function findReolinkSwitches(
  entityIds: string[],
  registry?: { entity_id: string; platform?: string; translation_key?: string | null }[],
): ReolinkSwitch[] {
  const out = new Map<string, ReolinkSwitch>();
  const add = (entityId: string, kind: SwitchKind) => {
    const suffix = SUFFIX[kind].find((s) => entityId.endsWith(s)) ?? '';
    out.set(entityId, { entityId, kind, camera: suffix ? entityId.slice(0, -suffix.length) : entityId });
  };
  for (const r of registry ?? []) {
    if (r.platform !== 'reolink' || !r.entity_id.startsWith('switch.')) continue;
    if (r.translation_key === 'record') add(r.entity_id, 'record');
    else if (r.translation_key === 'push_notifications' || r.translation_key === 'push') add(r.entity_id, 'push');
  }
  // without a registry (demo, or an older Home Assistant) go by the entity id
  if (!registry?.length) {
    for (const id of entityIds) {
      if (!id.startsWith('switch.') || out.has(id)) continue;
      if (id.endsWith('_record') && !id.endsWith('_manual_record')) add(id, 'record');
      else if (SUFFIX.push.some((s) => id.endsWith(s))) add(id, 'push');
    }
  }
  return [...out.values()].sort((a, b) => a.camera.localeCompare(b.camera) || a.kind.localeCompare(b.kind));
}

export function selectedSwitches(prefs: SecurityPrefs, found: ReolinkSwitch[]): string[] {
  const ids = found.map((s) => s.entityId);
  return prefs.switches === null ? ids : prefs.switches.filter((s) => ids.includes(s));
}

/** The people whose phones count; defaults to every person.* entity. */
export function trackedPeople(prefs: SecurityPrefs, entityIds: string[]): string[] {
  if (prefs.people.length) return prefs.people.filter((p) => entityIds.includes(p));
  // everyone: people in Home Assistant, plus phones that report through Haus Marks
  return entityIds.filter((id) => id.startsWith('person.') || id.startsWith('input_select.glass_house_phone_')).sort();
}

const isHome = (state: string | undefined) => state === 'home';

/**
 * Modes that mean people are at home on purpose (and an alarm going off). With phone locations
 * on, "someone is home" doesn't silence the cameras in these: Night is for when everyone is
 * home asleep, and nobody arms Home to have the cameras switched off.
 */
export const HOME_MODES = ['armed_home', 'armed_night', 'triggered'];

/** Jinja: true when someone being home should keep the cameras quiet right now. */
export function quietWhileHomeTemplate(modeEntity: string, people: string[]): string {
  return `(states(${JSON.stringify(modeEntity)}) not in ${JSON.stringify(HOME_MODES)} and ${someoneHomeTemplate(people)})`;
}

/** Jinja: true while anyone in the list is home. */
export function someoneHomeTemplate(people: string[]): string {
  return `${JSON.stringify(people)} | select('is_state', 'home') | list | count > 0`;
}

/** States of the mode entity in which alerts are on (an armed panel that's arming or triggered counts too). */
export function alertStates(modes: SecurityMode[]): string[] {
  const armed = modes.filter((m) => m !== 'disarmed');
  return [...modes, ...(armed.length ? ['arming', 'pending', 'triggered'] : [])];
}

export function modeAction(modeEntity: string, mode: SecurityMode, code?: string): Record<string, unknown> {
  if (modeEntity.startsWith('input_select.')) {
    return { action: 'input_select.select_option', target: { entity_id: modeEntity }, data: { option: mode } };
  }
  const service = { disarmed: 'alarm_disarm', armed_home: 'alarm_arm_home', armed_away: 'alarm_arm_away', armed_night: 'alarm_arm_night' }[mode];
  return { action: `alarm_control_panel.${service}`, target: { entity_id: modeEntity }, ...(code ? { data: { code } } : {}) };
}

/** Recording / push follow the mode (and presence). Null when there's nothing to control. */
export function cameraAutomation(prefs: SecurityPrefs, modeEntity: string, switches: string[], people: string[]): Record<string, unknown> | null {
  if (!prefs.camerasFollow || !switches.length || !modeEntity) return null;
  const presence = prefs.presence && people.length > 0;
  const on = `states(${JSON.stringify(modeEntity)}) in ${JSON.stringify(alertStates(prefs.alertModes))}` + (presence ? ` and not ${quietWhileHomeTemplate(modeEntity, people)}` : '');
  return {
    id: CAMERA_AUTOMATION_ID,
    alias: 'Haus Marks: camera recording & alerts',
    description:
      'Made in Haus Marks. Turns Reolink recording and push notifications on or off with the security mode' +
      (presence ? ', and off while anyone is home (except in Home and Night)' : '') +
      '. Cameras keep streaming. Edit it from the app so the two stay in sync.',
    mode: 'restart',
    // `to: null` = real state changes only, not every GPS / attribute update
    triggers: [
      { trigger: 'state', entity_id: [modeEntity], to: null },
      ...(presence ? [{ trigger: 'state', entity_id: people, to: null }] : []),
      { trigger: 'homeassistant', event: 'start' },
    ],
    conditions: [],
    actions: [
      {
        choose: [{ conditions: [{ condition: 'template', value_template: `{{ ${on} }}` }], sequence: [{ action: 'switch.turn_on', target: { entity_id: switches } }] }],
        default: [{ action: 'switch.turn_off', target: { entity_id: switches } }],
      },
    ],
  };
}

export function selectedLocks(prefs: SecurityPrefs, all: string[]): string[] {
  return prefs.locks === null ? all : prefs.locks.filter((l) => all.includes(l));
}

/** Arming (to one of the "on" modes) locks the chosen doors. Null when off or nothing to lock. */
export function lockAutomation(prefs: SecurityPrefs, modeEntity: string, locks: string[]): Record<string, unknown> | null {
  if (!prefs.lockOnArm || !locks.length || !modeEntity) return null;
  const armed = prefs.alertModes.filter((m) => m !== 'disarmed');
  const to = armed.length ? armed : SECURITY_MODES.filter((m) => m !== 'disarmed');
  return {
    id: LOCK_AUTOMATION_ID,
    alias: 'Haus Marks: lock doors when armed',
    description: 'Made in Haus Marks. Locks the doors when the security mode is armed. Edit it from the app.',
    mode: 'single',
    triggers: [{ trigger: 'state', entity_id: [modeEntity], to }],
    conditions: [],
    actions: [{ action: 'lock.lock', target: { entity_id: locks } }],
  };
}

export function selectedDoors(prefs: SecurityPrefs, all: string[]): string[] {
  const chosen = prefs.closeDoors ?? null;
  return chosen === null ? all : chosen.filter((d) => all.includes(d));
}

/**
 * Switching to Away or Night (or whichever modes were chosen) closes the chosen garage doors and
 * gates, but only the ones that aren't already closed — a one-button opener pressed while closed
 * would open it. Null when off or nothing to close.
 */
export function closeAutomation(prefs: SecurityPrefs, modeEntity: string, doors: string[]): Record<string, unknown> | null {
  const modes = (prefs.closeModes ?? DEFAULT_CLOSE_MODES).filter((m) => m !== 'disarmed');
  if (!prefs.closeOnArm || !doors.length || !modeEntity || !modes.length) return null;
  return {
    id: CLOSE_AUTOMATION_ID,
    alias: 'Haus Marks: close garage doors when armed',
    description: 'Made in Haus Marks. Closes garage doors and gates that are open when the security mode changes. Edit it from the app.',
    mode: 'single',
    triggers: [{ trigger: 'state', entity_id: [modeEntity], to: modes }],
    conditions: [],
    actions: [
      {
        repeat: {
          for_each: doors,
          sequence: [
            { condition: 'template', value_template: "{{ states(repeat.item) not in ['closed', 'closing', 'unavailable', 'unknown'] }}" },
            { action: 'cover.close_cover', target: { entity_id: '{{ repeat.item }}' } },
          ],
        },
      },
    ],
  };
}

/** First person home / last person gone → change the security mode. Null when it wouldn't do anything. */
export function presenceAutomation(prefs: SecurityPrefs, modeEntity: string, people: string[]): Record<string, unknown> | null {
  if (!prefs.presence || !people.length || !modeEntity) return null;
  if (prefs.onArrive === 'keep' && prefs.onLeave === 'keep') return null;
  const home = someoneHomeTemplate(people);
  const choose: Record<string, unknown>[] = [];
  if (prefs.onArrive !== 'keep') choose.push({ conditions: [{ condition: 'trigger', id: 'arrive' }], sequence: [modeAction(modeEntity, prefs.onArrive, prefs.code)] });
  if (prefs.onLeave !== 'keep') choose.push({ conditions: [{ condition: 'trigger', id: 'leave' }], sequence: [modeAction(modeEntity, prefs.onLeave, prefs.code)] });
  const delay = Math.max(0, Math.round(prefs.leaveDelay));
  return {
    id: PRESENCE_AUTOMATION_ID,
    alias: 'Haus Marks: security by phone location',
    description: 'Made in Haus Marks. Changes the security mode when the first person gets home or the last one leaves. Edit it from the app.',
    mode: 'restart',
    triggers: [
      { trigger: 'template', value_template: `{{ ${home} }}`, id: 'arrive' },
      { trigger: 'template', value_template: `{{ not (${home}) }}`, id: 'leave', ...(delay ? { for: { minutes: delay } } : {}) },
    ],
    conditions: [],
    actions: [{ choose }],
  };
}

/**
 * With phone locations on, a schedule that arms Away is skipped while anyone is home (nobody
 * wants the alarm armed Away around them). Disarming and Home/Night schedules always run.
 */
export function scheduleGuard(prefs: SecurityPrefs | undefined, people: string[]) {
  if (!prefs?.presence || !people.length) return undefined;
  return { awayOnlyWhenEmpty: `{{ not (${someoneHomeTemplate(people)}) }}` };
}

export interface CameraStatus {
  on: boolean;
  /** short reason, e.g. "Alarm is Away" or "Alex is home" */
  reason: string;
}

const MODE_LABEL: Record<string, string> = { disarmed: 'Off', armed_home: 'Home', armed_away: 'Away', armed_night: 'Night', arming: 'arming', pending: 'pending', triggered: 'triggered' };

/** What the automation should be doing right now (shown on the Security tab). */
export function cameraStatus(
  prefs: SecurityPrefs,
  modeState: string | undefined,
  people: { id: string; name: string; state: string | undefined }[],
  modeNoun = 'Alarm',
): CameraStatus {
  const home = prefs.presence && !HOME_MODES.includes(modeState ?? '') ? people.filter((p) => isHome(p.state)) : [];
  if (home.length) {
    const who = home.length === 1 ? `${home[0].name} is home` : home.length === 2 ? `${home[0].name} and ${home[1].name} are home` : `${home.length} people are home`;
    return { on: false, reason: who };
  }
  const label = MODE_LABEL[modeState ?? ''] ?? modeState ?? 'unknown';
  const on = !!modeState && alertStates(prefs.alertModes).includes(modeState);
  const away = prefs.presence && people.length && !people.some((p) => isHome(p.state)) ? 'Everyone is away · ' : '';
  return { on, reason: `${away}${modeNoun} is ${label}` };
}
