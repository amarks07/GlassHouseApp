import type { HassEntities } from 'home-assistant-js-websocket';
import { useMemo } from 'react';

import { useSettings } from '@/state/settings';
import { canStream, oneTilePerCamera, type CamInfo } from '@/widgets/cameraStreams';
import { domainOf, nameOf } from './format';
import { useAllEntities, useHass } from './HomeAssistantProvider';

/** Camera ids in the user's chosen order; cameras not in the saved order go at the end. */
export function useOrderedCameras(): string[] {
  const entities = useAllEntities();
  const { store } = useHass();
  const { settings } = useSettings();
  return useMemo(() => {
    const all = Object.keys(entities).filter((id) => domainOf(id) === 'camera');
    const known = settings.cameraOrder.filter((id) => all.includes(id));
    const rest = all.filter((id) => !known.includes(id)).sort((a, b) => nameOf(entities[a], a).localeCompare(nameOf(entities[b], b)));
    // one tile per physical camera (Reolink adds Clear and snapshot-only entities beside Fluent)
    return oneTilePerCamera([...known, ...rest], cameraInfos(entities, store.entityDevice));
  }, [entities, settings.cameraOrder, store.entityDevice]);
}

/** Every camera entity with what's needed to pick a stream for it. */
export function cameraInfos(entities: HassEntities, entityDevice: Record<string, string>): CamInfo[] {
  return Object.values(entities)
    .filter((e) => domainOf(e.entity_id) === 'camera')
    .map((e) => ({ id: e.entity_id, device: entityDevice[e.entity_id], stream: canStream(e.attributes.supported_features), available: e.state !== 'unavailable' }));
}
