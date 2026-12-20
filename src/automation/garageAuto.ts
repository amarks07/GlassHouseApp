/**
 * Garage by location, run by Home Assistant. Pure: builds the automation and is tested in
 * tests/garage.test.js.
 *
 * Home Assistant already knows where each person is (from Haus Marks' own phone reporting,
 * or the Home Assistant app). So instead of the phone opening the door itself — which needs
 * the app to wake up, reach Home Assistant and still be signed in — Haus Marks saves one
 * automation in Home Assistant that watches that person and opens / closes the chosen doors.
 * It runs whether Haus Marks is open, closed or not even installed on that phone.
 *
 * Safety rules (same as before, now inside Home Assistant):
 *  - Arriving only opens a door after the person was away for at least `minAway` minutes,
 *    so GPS drift at the edge of home can't open it. A restart of Home Assistant
 *    (unknown / unavailable → home) never counts as arriving.
 *  - It only opens a door that is closed, and only closes one that is open, so a late
 *    update can't reverse something you just did by hand.
 */

export const GARAGE_AUTOMATION_PREFIX = 'glass_house_garage_';

export interface GarageAutoPrefs {
  enabled: boolean;
  /** person.* / device_tracker.* / Haus Marks phone (input_select.glass_house_phone_*) */
  person: string | null;
  doors: string[];
  open: boolean;
  close: boolean;
  /** minutes away before arriving opens the door */
  minAway: number;
}

export function garageAutomationId(person: string): string {
  return GARAGE_AUTOMATION_PREFIX + person.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

/** Entities that say whether someone is home: people, GPS phones, Haus Marks phones. */
export function isPresenceEntity(id: string, attrs?: Record<string, unknown>): boolean {
  return id.startsWith('person.') || id.startsWith('input_select.glass_house_phone_') || (id.startsWith('device_tracker.') && attrs?.source_type === 'gps');
}

const IGNORED = "['unknown', 'unavailable']";

/** The automation Home Assistant should have, or null when there's nothing for it to do. */
export function garageAutomation(p: GarageAutoPrefs, personName: string): Record<string, unknown> | null {
  if (!p.enabled || !p.person || !p.doors.length || !(p.open || p.close)) return null;
  const minAway = Math.max(0, Math.round(p.minAway));
  const forEachDoor = (states: string[], action: string) => ({
    repeat: {
      for_each: p.doors,
      sequence: [
        // a door in another state is skipped; the rest still run
        { condition: 'template', value_template: `{{ states(repeat.item) in ${JSON.stringify(states)} }}` },
        { action: `cover.${action}`, target: { entity_id: '{{ repeat.item }}' } },
      ],
    },
  });
  const choose: Record<string, unknown>[] = [];
  if (p.open)
    choose.push({
      conditions: [
        { condition: 'trigger', id: 'arrive' },
        { condition: 'template', value_template: `{{ (now() - trigger.from_state.last_changed).total_seconds() >= ${minAway * 60} }}` },
      ],
      sequence: [forEachDoor(['closed', 'closing'], 'open_cover')],
    });
  if (p.close) choose.push({ conditions: [{ condition: 'trigger', id: 'leave' }], sequence: [forEachDoor(['open', 'opening'], 'close_cover')] });

  const what = [p.open && 'opens the garage when they get home', p.close && 'closes it when they leave'].filter(Boolean).join(' and ');
  return {
    id: garageAutomationId(p.person),
    alias: `Haus Marks: garage for ${personName}`,
    description: `Made in Haus Marks. Watches ${personName} and ${what}. Runs in Home Assistant, so the app doesn't need to be open. Edit it from the app so the two stay in sync.`,
    mode: 'queued',
    max: 5,
    variables: { haus_marks_garage: { ...p, minAway } },
    triggers: [
      ...(p.open ? [{ trigger: 'state', entity_id: [p.person], to: 'home', id: 'arrive' }] : []),
      ...(p.close ? [{ trigger: 'state', entity_id: [p.person], from: 'home', id: 'leave' }] : []),
    ],
    // a Home Assistant restart or a phone dropping off isn't arriving or leaving
    conditions: [
      {
        condition: 'template',
        value_template: `{{ trigger.from_state is not none and trigger.to_state is not none and trigger.from_state.state not in ${IGNORED} and trigger.to_state.state not in ${IGNORED} }}`,
      },
    ],
    actions: [{ choose }],
  };
}

/** Which presence entity to watch: the one chosen, else this phone's own Haus Marks entity. */
export function garagePerson(chosen: string | null | undefined, phoneEntity: string | null | undefined): string | null {
  return chosen || phoneEntity || null;
}
