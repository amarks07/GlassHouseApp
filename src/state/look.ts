import type { PersonalSettings } from '@/people/household';
import { useSettings } from './settings';

export type ActivePerson = PersonalSettings & { id: string };

/** Whose settings are showing (the signed-in person, or the one picked at the hub), with their own settings. */
export function useActivePerson(): ActivePerson | null {
  const { raw, activePersonId } = useSettings();
  if (!activePersonId) return null;
  return { ...raw.people[activePersonId], id: activePersonId };
}

/** The look in effect right now: the active person's own, over the home's. */
export function useLook() {
  const { settings } = useSettings();
  const person = useActivePerson();
  return {
    theme: settings.theme,
    backgroundId: settings.backgroundId,
    customBackgroundUri: settings.customBackgroundUri,
    glassStyle: settings.glassStyle,
    backgroundBlur: settings.backgroundBlur,
    backgroundDim: settings.backgroundDim,
    person,
  };
}
