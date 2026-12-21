/**
 * Garage by location, run by Home Assistant. Pure: builds the automation and is tested in
 * tests/garage.test.js.
 *
 * Home Assistant already knows where each person is (from Haus Marks' own phone reporting,
 * or the Home Assistant app). So instead of a phone opening the door itself — which needs
 * the app to wake up, reach Home Assistant and still be signed in — Haus Marks saves one
 * automation in Home Assistant for the whole home. It watches everyone chosen and opens /
 * closes the chosen doors as each of them comes and goes. It runs whether Haus Marks is open,
 * closed or not even installed on those phones. The automation also carries its settings
 * (`variables.haus_marks_garage`), so every device shows and edits the same setup.
 *
 * Safety rules (inside Home Assistant):
 *  - Arriving only opens a door after that person was away for at least `minAway` minutes,
 *    so GPS drift at the edge of home can't open it. A restart of Home Assistant
 *    (unknown / unavailable → home) never counts as arriving.
 *  - It only opens a door that is closed, and only closes one that is open, so a late
 *    update (or a second person arriving in the same car) can't reverse what just happened.
 *  - "Close when everyone's gone" only closes once none of the chosen people is home.
 */

export const GARAGE_AUTOMATION_PREFIX = 'glass_house_garage_';
/** the one automation for the whole home */
export const GARAGE_HOME_ID = `${GARAGE_AUTOMATION_PREFIX}home`;

export type CloseWhen = 'anyone' | 'everyone';

export interface GarageAutoPrefs {
  enabled: boolean;
  /** person.* / device_tracker.* / Haus Marks phones (input_select.glass_house_phone_*) */
  people: string[];
  doors: string[];
  open: boolean;
  close: boolean;
  /** close as soon as anyone leaves, or only once everyone chosen has left */
  closeWhen: CloseWhen;
  /** minutes away before arriving opens the door */
  minAway: number;
}

export const defaultGaragePrefs: GarageAutoPrefs = { enabled: false, people: [], doors: [], open: true, close: true, closeWhen: 'anyone', minAway: 5 };

/** The id the older, one-person-per-phone automations used. */
export function garageAutomationId(person: string): string {
  return GARAGE_AUTOMATION_PREFIX + person.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

/** One of the older per-person garage automations (before one per home). */
export const isLegacyGarageId = (id: unknown): id is string => typeof id === 'string' && id.startsWith(GARAGE_AUTOMATION_PREFIX) && id !== GARAGE_HOME_ID;

/** Entities that say whether someone is home: people, GPS phones, Haus Marks phones. */
export function isPresenceEntity(id: string, attrs?: Record<string, unknown>): boolean {
  return id.startsWith('person.') || id.startsWith('input_select.glass_house_phone_') || (id.startsWith('device_tracker.') && attrs?.source_type === 'gps');
}

/** Whether the automation has everything it needs to do something. */
export const garageActive = (p: GarageAutoPrefs) => p.enabled && p.people.length > 0 && p.doors.length > 0 && (p.open || p.close);

const IGNORED = "['unknown', 'unavailable']";

/** "Adam", "Adam and Sam", "Adam, Sam and Alex" */
export function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/**
 * The automation Home Assistant should have. It's saved even when off or half set up (with no
 * triggers), so the choices made on one device show on every other.
 */
export function garageAutomation(p: GarageAutoPrefs, nameOf: (entityId: string) => string = (id) => id.split('.')[1] ?? id): Record<string, unknown> {
  const prefs = normalizePrefs(p);
  const active = garageActive(prefs);
  const who = joinNames(prefs.people.map(nameOf));
  const forEachDoor = (states: string[], action: string) => ({
    repeat: {
      for_each: prefs.doors,
      sequence: [
        // a door in another state is skipped; the rest still run
        { condition: 'template', value_template: `{{ states(repeat.item) in ${JSON.stringify(states)} }}` },
        { action: `cover.${action}`, target: { entity_id: '{{ repeat.item }}' } },
      ],
    },
  });
  const choose: Record<string, unknown>[] = [];
  if (prefs.open)
    choose.push({
      conditions: [
        { condition: 'trigger', id: 'arrive' },
        { condition: 'template', value_template: `{{ (now() - trigger.from_state.last_changed).total_seconds() >= ${prefs.minAway * 60} }}` },
      ],
      sequence: [forEachDoor(['closed', 'closing'], 'open_cover')],
    });
  if (prefs.close)
    choose.push({
      conditions: [
        { condition: 'trigger', id: 'leave' },
        // someone else still home keeps the door as it is
        ...(prefs.closeWhen === 'everyone' && prefs.people.length > 1
          ? [{ condition: 'template', value_template: `{{ expand(${JSON.stringify(prefs.people)}) | selectattr('state', 'eq', 'home') | list | length == 0 }}` }]
          : []),
      ],
      sequence: [forEachDoor(['open', 'opening'], 'close_cover')],
    });

  const what = [
    prefs.open && 'opens the garage when one of them gets home',
    prefs.close && (prefs.closeWhen === 'everyone' && prefs.people.length > 1 ? 'closes it once they have all left' : 'closes it when one of them leaves'),
  ]
    .filter(Boolean)
    .join(' and ');
  return {
    id: GARAGE_HOME_ID,
    alias: who ? `Haus Marks: garage for ${who}` : 'Haus Marks: garage by location',
    description: active
      ? `Made in Haus Marks. Watches ${who} and ${what}. Runs in Home Assistant, so the app doesn't need to be open. Edit it from the app so the two stay in sync.`
      : 'Made in Haus Marks. Turned off, or not set up yet: change it in Haus Marks under Settings → Garage automation.',
    mode: 'queued',
    max: 10,
    variables: { haus_marks_garage: prefs },
    triggers: active
      ? [
          ...(prefs.open ? [{ trigger: 'state', entity_id: prefs.people, to: 'home', id: 'arrive' }] : []),
          ...(prefs.close ? [{ trigger: 'state', entity_id: prefs.people, from: 'home', id: 'leave' }] : []),
        ]
      : [],
    // a Home Assistant restart or a phone dropping off isn't arriving or leaving
    conditions: [
      {
        condition: 'template',
        value_template: `{{ trigger.from_state is not none and trigger.to_state is not none and trigger.from_state.state not in ${IGNORED} and trigger.to_state.state not in ${IGNORED} }}`,
      },
    ],
    actions: choose.length ? [{ choose }] : [],
  };
}

const uniq = (xs: unknown): string[] => (Array.isArray(xs) ? [...new Set(xs.filter((x): x is string => typeof x === 'string' && x.includes('.')))] : []);

/** Prefs with sane values (and no duplicates). */
export function normalizePrefs(p: Partial<GarageAutoPrefs> & { person?: unknown }): GarageAutoPrefs {
  const people = uniq([...(Array.isArray(p.people) ? p.people : []), ...(typeof p.person === 'string' ? [p.person] : [])]);
  const minAway = Number(p.minAway);
  return {
    enabled: p.enabled === true,
    people,
    doors: uniq(p.doors),
    open: p.open !== false,
    close: p.close !== false,
    closeWhen: p.closeWhen === 'everyone' ? 'everyone' : 'anyone',
    minAway: Number.isFinite(minAway) ? Math.max(0, Math.round(minAway)) : defaultGaragePrefs.minAway,
  };
}

/** The settings stored in an automation Haus Marks made (this one or an older per-person one). */
export function prefsFromAutomation(config: unknown): GarageAutoPrefs | null {
  const v = (config as { variables?: { haus_marks_garage?: unknown } } | null)?.variables?.haus_marks_garage;
  if (!v || typeof v !== 'object') return null;
  return normalizePrefs(v as Partial<GarageAutoPrefs>);
}

/**
 * Folds the older one-person automations into the home's: everyone they watched and every
 * door they drove, on if any of them was on. The home's own choices win where it has any.
 */
export function mergeGaragePrefs(home: GarageAutoPrefs | null, legacy: GarageAutoPrefs[]): GarageAutoPrefs {
  const on = legacy.filter((l) => l.enabled);
  const base = home ?? on[0] ?? legacy[0] ?? defaultGaragePrefs;
  return normalizePrefs({
    ...base,
    enabled: base.enabled || on.length > 0,
    people: [...base.people, ...on.flatMap((l) => l.people)],
    doors: [...base.doors, ...on.flatMap((l) => l.doors)],
    open: home ? home.open : on.some((l) => l.open) || base.open,
    close: home ? home.close : on.some((l) => l.close) || base.close,
    minAway: home ? home.minAway : Math.max(base.minAway, ...on.map((l) => l.minAway)),
  });
}
