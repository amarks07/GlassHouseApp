import { useState } from 'react';

import { loadAreas, useHass } from './HomeAssistantProvider';
import type { Area } from './store';

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '') || `room_${Date.now().toString(36)}`;

/**
 * Edit rooms without opening Home Assistant: create, rename and delete areas, and move
 * devices between them. Uses the area / device / entity registries over the websocket
 * (needs an administrator token). In demo mode the changes stay in the app.
 *
 * Moving: if the entity belongs to a device, the whole device moves (that's how Home
 * Assistant groups things — a smart plug's switch and power sensor stay together) unless
 * `onlyThis` is set, which pins just that entity to the room.
 */
export function useRoomEditor() {
  const { sendMessage, store, status } = useHass();
  const demo = status === 'demo';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      if (!demo) await loadAreas(sendMessage, store);
      return true;
    } catch (e) {
      const m = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
      setError(/unauthorized|admin/i.test(m) ? 'Home Assistant needs an administrator token to change rooms.' : m);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const local = (areas: Area[], entityAreas: Record<string, string>) => store.setAreas(areas, entityAreas);

  return {
    busy,
    error,
    createRoom: (name: string) =>
      run(async () => {
        if (demo) {
          const id = slug(name);
          local([...store.areas, { area_id: id, name }], store.entityAreas);
          return;
        }
        await sendMessage({ type: 'config/area_registry/create', name });
      }),
    renameRoom: (areaId: string, name: string) =>
      run(async () => {
        if (demo) return local(store.areas.map((a) => (a.area_id === areaId ? { ...a, name } : a)), store.entityAreas);
        await sendMessage({ type: 'config/area_registry/update', area_id: areaId, name });
      }),
    deleteRoom: (areaId: string) =>
      run(async () => {
        if (demo) {
          const ea = Object.fromEntries(Object.entries(store.entityAreas).filter(([, a]) => a !== areaId));
          return local(store.areas.filter((a) => a.area_id !== areaId), ea);
        }
        // Home Assistant un-assigns its devices; they show up under "Not in a room"
        await sendMessage({ type: 'config/area_registry/delete', area_id: areaId });
      }),
    /** move an entity (and, by default, its whole device) to a room; null = no room */
    move: (entityId: string, areaId: string | null, onlyThis = false) =>
      run(async () => {
        const device = store.entityDevice[entityId];
        if (demo) {
          const ea = { ...store.entityAreas };
          const targets = device && !onlyThis ? Object.keys(store.entityDevice).filter((id) => store.entityDevice[id] === device) : [entityId];
          for (const id of targets.length ? targets : [entityId]) {
            if (areaId) ea[id] = areaId;
            else delete ea[id];
          }
          return local(store.areas, ea);
        }
        if (device && !onlyThis) {
          await sendMessage({ type: 'config/device_registry/update', device_id: device, area_id: areaId });
          // an entity pinned to another room would stay behind: let it follow its device
          if (store.entityOverride[entityId]) await sendMessage({ type: 'config/entity_registry/update', entity_id: entityId, area_id: null });
        } else {
          await sendMessage({ type: 'config/entity_registry/update', entity_id: entityId, area_id: areaId });
        }
      }),
    deviceOf: (entityId: string) => store.entityDevice[entityId],
    siblingsOf: (entityId: string) => {
      const d = store.entityDevice[entityId];
      return d ? Object.keys(store.entityDevice).filter((id) => id !== entityId && store.entityDevice[id] === d) : [];
    },
  };
}
