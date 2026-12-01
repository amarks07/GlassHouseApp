import { useSyncExternalStore } from 'react';

import type { PersonProfile } from '@/people/match';
import { useSettings } from './settings';

/*
 * The look (theme, background, glass) can be borrowed by a person profile while that person
 * is at the hub. Your saved Appearance settings are never changed; the profile only overlays them.
 */
let activeId: string | null = null;
const listeners = new Set<() => void>();
export function setActivePerson(id: string | null) {
  if (id === activeId) return;
  activeId = id;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const get = () => activeId;
export const useActivePersonId = () => useSyncExternalStore(subscribe, get, get);

export function useActivePerson(): PersonProfile | null {
  const id = useActivePersonId();
  const { settings } = useSettings();
  if (!id || !settings.personThemesEnabled) return null;
  return settings.personThemes.find((p) => p.id === id) ?? null;
}

/** The look in effect right now: your Appearance settings, or the recognized person's. */
export function useLook() {
  const { settings } = useSettings();
  const person = useActivePerson();
  return {
    theme: person?.theme ?? settings.theme,
    backgroundId: person ? person.backgroundId : settings.backgroundId,
    customBackgroundUri: person ? person.customBackgroundUri : settings.customBackgroundUri,
    glassStyle: person?.glassStyle ?? settings.glassStyle,
    backgroundBlur: settings.backgroundBlur,
    backgroundDim: settings.backgroundDim,
    person,
  };
}
