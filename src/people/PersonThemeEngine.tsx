import { useEffect } from 'react';

import { useHass } from '@/ha/HomeAssistantProvider';
import { requestWake } from '@/shell/Screensaver';
import { useDashboards } from '@/state/dashboards';
import { setActivePerson, useActivePerson } from '@/state/look';
import { useSettings } from '@/state/settings';
import { matchProfile, recognizedNames } from './match';

/** the dashboard that was showing before a person's took over */
const household: { id: string | null } = { id: null };

/**
 * Watches Home Assistant's face recognition for the hub camera. When it recognizes someone
 * with a profile, the hub wakes and wears their theme; when the screen goes back to sleep
 * the household look returns.
 */
export function PersonThemeEngine({ asleep }: { asleep: boolean }) {
  const { settings } = useSettings();
  const { store } = useHass();
  const entity = settings.personThemesEnabled ? settings.faceEntity : '';
  const profiles = settings.personThemes;

  useEffect(() => {
    if (!entity) {
      setActivePerson(null);
      return;
    }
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
        // an unfamiliar face ("unknown" / "no match") gets the household look; a cleared sensor changes nothing
        if (/^(unknown|no[ _]match|unrecognized|stranger)$/i.test(e.state.trim())) setActivePerson(null);
        return;
      }
      // a face with a profile gets their look and layout; anyone else gets the household's
      const who = matchProfile(profiles, names);
      setActivePerson(who?.id ?? null);
      requestWake();
    };
    check();
    return store.subscribe(check);
  }, [entity, profiles, store]);

  useEffect(() => {
    if (asleep) setActivePerson(null);
  }, [asleep]);

  // their Home dashboard while they're here; the household's comes back afterwards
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
    // only react to who is here, not to dashboard switches made by hand meanwhile
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);

  return null;
}
