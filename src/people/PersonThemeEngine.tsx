import { useEffect, useRef } from 'react';

import { useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { requestWake } from '@/shell/Screensaver';
import { useDashboards } from '@/state/dashboards';
import { useActivePerson } from '@/state/look';
import { useSettings } from '@/state/settings';
import { setChosenPerson } from './active';
import { householdPeople, linkLegacyPeople, type HouseholdPerson } from './household';
import { matchProfile, recognizedNames } from './match';

/** the dashboard that was showing before a person's took over */
const household: { id: string | null } = { id: null };

/** Everyone in the home with a Home Assistant account (for the hub's switcher and People settings). */
export function useHousehold(): HouseholdPerson[] {
  const all = useAllEntities();
  const { raw } = useSettings();
  return householdPeople(all, raw.people);
}

/**
 * Who the app is for right now. On the home hub: whoever Home Assistant's face recognition sees
 * walk up (the hub wakes and wears their look), until the screen sleeps again. Everywhere:
 * the active person's Home dashboard. Also moves looks saved before accounts to the matching
 * account. Renders nothing.
 */
export function PersonThemeEngine({ asleep }: { asleep: boolean }) {
  const { settings, raw, updateRaw } = useSettings();
  const { store } = useHass();
  const hub = raw.homeHub;
  const entity = hub && settings.personThemesEnabled ? settings.faceEntity : '';
  const people = raw.people;

  useEffect(() => {
    if (!entity) return;
    let prev = '';
    const check = () => {
      const e = store.getAll()[entity];
      if (!e) return;
      const sig = `${e.state}|${e.last_updated}`;
      if (sig === prev) return;
      const first = prev === '';
      prev = sig;
      if (first) return; // only react to new sightings, not whatever was last seen hours ago
      const names = recognizedNames(e.state, e.attributes);
      if (!names.length) {
        // an unfamiliar face ("unknown" / "no match") gets the hub's own look; a cleared sensor changes nothing
        if (/^(unknown|no[ _]match|unrecognized|stranger)$/i.test(e.state.trim())) setChosenPerson(null);
        return;
      }
      const who = matchProfile(householdPeople(store.getAll(), people), names);
      setChosenPerson(who?.id ?? null);
      requestWake();
    };
    check();
    return store.subscribe(check);
  }, [entity, people, store]);

  // the hub goes back to its own person when it sleeps, or stops being the hub
  useEffect(() => {
    if (asleep || !hub) setChosenPerson(null);
  }, [asleep, hub]);

  // looks saved before accounts move to the account with the same name
  const legacy = raw.personThemes;
  const linked = useRef(false);
  useEffect(() => {
    if (!legacy.length || linked.current) return;
    // once Home Assistant's people have loaded; leftovers wait for People settings
    let unsub: (() => void) | null = null;
    const tryLink = () => {
      const accounts = householdPeople(store.getAll(), people);
      if (!accounts.length || linked.current) return;
      linked.current = true;
      unsub?.();
      const out = linkLegacyPeople(legacy, accounts, people);
      if (out) updateRaw({ people: out.people, personThemes: out.legacy });
    };
    unsub = store.subscribe(tryLink);
    tryLink();
    return () => unsub?.();
  }, [legacy, people, store, updateRaw]);

  // their Home dashboard while it's theirs; the household's comes back afterwards
  const person = useActivePerson();
  const { dashboards, active, setActive } = useDashboards();
  const want = person?.dashboardId && dashboards.some((d) => d.id === person.dashboardId) ? person.dashboardId : null;
  useEffect(() => {
    if (want) {
      if (household.id === null) household.id = active.id;
      if (active.id !== want) setActive(want);
    } else if (household.id !== null) {
      const back = household.id;
      household.id = null;
      if (dashboards.some((d) => d.id === back) && back !== active.id) setActive(back);
    }
    // only react to whose it is, not to dashboard switches made by hand meanwhile
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);

  return null;
}
