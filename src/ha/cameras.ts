import { useMemo } from 'react';

import { useSettings } from '@/state/settings';
import { domainOf, nameOf } from './format';
import { useAllEntities } from './HomeAssistantProvider';

/** Camera ids in the user's chosen order; cameras not in the saved order go at the end. */
export function useOrderedCameras(): string[] {
  const entities = useAllEntities();
  const { settings } = useSettings();
  return useMemo(() => {
    const all = Object.keys(entities).filter((id) => domainOf(id) === 'camera');
    const known = settings.cameraOrder.filter((id) => all.includes(id));
    const rest = all.filter((id) => !known.includes(id)).sort((a, b) => nameOf(entities[a], a).localeCompare(nameOf(entities[b], b)));
    return [...known, ...rest];
  }, [entities, settings.cameraOrder]);
}
