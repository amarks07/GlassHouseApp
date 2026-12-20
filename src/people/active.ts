import { useSyncExternalStore } from 'react';

/*
 * The person picked at the home hub, by the switcher at the top right or by face recognition
 * (a Home Assistant user id). Only used on a device set up as the home hub; null means whoever is
 * signed in on it. Not saved: the hub goes back to its signed-in person when it sleeps or restarts.
 */
let chosen: string | null = null;
const listeners = new Set<() => void>();

export function setChosenPerson(id: string | null) {
  if (id === chosen) return;
  chosen = id;
  listeners.forEach((l) => l());
}
export const getChosenPerson = () => chosen;
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const useChosenPerson = () => useSyncExternalStore(subscribe, getChosenPerson, getChosenPerson);
