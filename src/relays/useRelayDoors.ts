import type { HassEntity } from 'home-assistant-js-websocket';
import { useCallback, useEffect, useState } from 'react';

import { useHass } from '@/ha/HomeAssistantProvider';
import type { EntityStore } from '@/ha/store';
import { useSettings } from '@/state/settings';
import { doorState, parseOptions, templateOptions, type RelayDoorConfig } from './relayDoor';

/** A door saved in Home Assistant as a template cover. */
export interface RelayDoor {
  /** the template helper's config entry */
  entryId: string;
  /** cover.* (null until Home Assistant has registered it) */
  entityId: string | null;
  config: RelayDoorConfig;
}

interface FlowResult {
  type: 'menu' | 'form' | 'create_entry' | 'abort' | string;
  flow_id: string;
  step_id?: string;
  errors?: Record<string, string> | null;
  reason?: string;
  data_schema?: { name: string; description?: { suggested_value?: unknown } }[];
  result?: { entry_id?: string } | string;
}

interface RegistryEntry {
  entity_id: string;
  config_entry_id: string | null;
}

/* The demo house keeps its doors in memory (there's no server to save them to). */
let demoDoors: RelayDoor[] = [];
const demoSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'door';

function demoEntity(store: EntityStore, c: RelayDoorConfig, id: string): HassEntity {
  const s = doorState(c, (x) => store.get(x));
  const t = new Date().toISOString();
  return {
    entity_id: id,
    state: s === 'unknown' ? 'closed' : s,
    attributes: { friendly_name: c.name, ...(c.kind ? { device_class: c.kind } : {}), supported_features: c.mode === 'pair' && c.stopRelay ? 11 : 3 } as HassEntity['attributes'],
    last_changed: t,
    last_updated: t,
    context: { id, parent_id: null, user_id: null },
  };
}

function flowError(r: FlowResult): string {
  if (r.type === 'abort') return `Home Assistant stopped: ${r.reason ?? 'unknown reason'}.`;
  const errs = Object.values(r.errors ?? {});
  if (errs.length) return `Home Assistant didn't accept it: ${errs.join(', ')}.`;
  return "Home Assistant didn't accept it.";
}

/**
 * Doors made from relays and sensors, saved to Home Assistant as template cover helpers.
 * Needs an administrator token (the same as schedules and security automations).
 */
export function useRelayDoors() {
  const { status, store, apiGet, apiSend, sendMessage } = useHass();
  const { settings, update } = useSettings();
  const demo = status === 'demo';
  const [doors, setDoors] = useState<RelayDoor[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((n) => n + 1), []);

  const registry = useCallback(() => sendMessage<RegistryEntry[]>({ type: 'config/entity_registry/list' }), [sendMessage]);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (demo) return demoDoors;
      if (status !== 'connected') return null;
      const entries = await apiGet<{ entry_id: string; title: string }[]>('/api/config/config_entries/entry?domain=template');
      const reg = await registry();
      const out: RelayDoor[] = [];
      for (const e of entries) {
        const entityId = reg.find((r) => r.config_entry_id === e.entry_id && r.entity_id.startsWith('cover.'))?.entity_id;
        if (!entityId) continue;
        // the options form comes back filled in with what's saved; read it, then cancel
        const flow = await apiSend<FlowResult>('POST', '/api/config/config_entries/options/flow', { handler: e.entry_id });
        apiSend('DELETE', `/api/config/config_entries/options/flow/${flow.flow_id}`).catch(() => {});
        const saved = Object.fromEntries((flow.data_schema ?? []).map((f) => [f.name, f.description?.suggested_value]));
        const name = (store.get(entityId)?.attributes.friendly_name as string | undefined) ?? e.title;
        const config = parseOptions(saved, name);
        if (config) out.push({ entryId: e.entry_id, entityId, config });
      }
      return out;
    })().then(
      (list) => {
        if (!alive) return;
        setDoors(list);
        setError(null);
      },
      (e: unknown) => {
        if (!alive) return;
        setDoors([]);
        setError(e instanceof Error ? e.message : "Couldn't load doors from Home Assistant.");
      },
    );
    return () => {
      alive = false;
    };
  }, [demo, status, tick, apiGet, apiSend, registry, store]);

  /** Create a door, or update `existing`. Returns the cover's entity id when known. */
  const save = useCallback(
    async (config: RelayDoorConfig, existing?: RelayDoor): Promise<string | null> => {
      const deviceId = store.entityDevice[config.relay];
      if (demo) {
        const entityId = existing?.entityId ?? `cover.${demoSlug(config.name)}`;
        store.patch([demoEntity(store, config, entityId)]);
        const door = { entryId: existing?.entryId ?? entityId, entityId, config };
        demoDoors = existing ? demoDoors.map((d) => (d.entryId === existing.entryId ? door : d)) : [...demoDoors, door];
        refresh();
        return entityId;
      }
      if (existing) {
        const flow = await apiSend<FlowResult>('POST', '/api/config/config_entries/options/flow', { handler: existing.entryId });
        const done = await apiSend<FlowResult>('POST', `/api/config/config_entries/options/flow/${flow.flow_id}`, templateOptions(config, { forCreate: false, deviceId }));
        if (done.type !== 'create_entry') {
          apiSend('DELETE', `/api/config/config_entries/options/flow/${flow.flow_id}`).catch(() => {});
          throw new Error(flowError(done));
        }
        if (existing.entityId && config.name !== existing.config.name) {
          await sendMessage({ type: 'config/entity_registry/update', entity_id: existing.entityId, name: config.name }).catch(() => {});
          await sendMessage({ type: 'config_entries/update', entry_id: existing.entryId, title: config.name }).catch(() => {});
        }
        refresh();
        return existing.entityId;
      }
      const menu = await apiSend<FlowResult>('POST', '/api/config/config_entries/flow', { handler: 'template', show_advanced_options: false });
      const abort = () => apiSend('DELETE', `/api/config/config_entries/flow/${menu.flow_id}`).catch(() => {});
      const form = await apiSend<FlowResult>('POST', `/api/config/config_entries/flow/${menu.flow_id}`, { next_step_id: 'cover' });
      if (form.type !== 'form' || form.step_id !== 'cover') {
        abort();
        throw new Error('This Home Assistant can’t make cover helpers yet. Update Home Assistant and try again.');
      }
      const done = await apiSend<FlowResult>('POST', `/api/config/config_entries/flow/${menu.flow_id}`, templateOptions(config, { forCreate: true, deviceId }));
      if (done.type !== 'create_entry') {
        abort();
        throw new Error(flowError(done));
      }
      const entryId = typeof done.result === 'string' ? done.result : done.result?.entry_id;
      refresh();
      if (!entryId) return null;
      // Home Assistant registers the entity a moment after the helper is made
      for (let i = 0; i < 5; i++) {
        const hit = (await registry()).find((r) => r.config_entry_id === entryId && r.entity_id.startsWith('cover.'));
        if (hit) return hit.entity_id;
        await new Promise((r) => setTimeout(r, 400));
      }
      return null;
    },
    [demo, store, apiSend, sendMessage, registry, refresh],
  );

  const remove = useCallback(
    async (door: RelayDoor) => {
      if (demo) {
        demoDoors = demoDoors.filter((d) => d.entryId !== door.entryId);
        const all = { ...store.getAll() };
        if (door.entityId) delete all[door.entityId];
        store.setAll(all);
      } else {
        await apiSend('DELETE', `/api/config/config_entries/entry/${door.entryId}`);
      }
      // a deleted door can't be opened by location any more
      if (door.entityId && settings.garageAutoEntities.includes(door.entityId)) {
        update({ garageAutoEntities: settings.garageAutoEntities.filter((d) => d !== door.entityId) });
      }
      refresh();
    },
    [demo, store, apiSend, settings.garageAutoEntities, update, refresh],
  );

  return { doors, error, loading: doors === null && (demo || status === 'connected'), refresh, save, remove, available: demo || status === 'connected' };
}
