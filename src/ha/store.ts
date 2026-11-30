import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';

export interface Area {
  area_id: string;
  name: string;
}

type Listener = () => void;

/**
 * Tiny external store for entity state. Components subscribe to single
 * entities through useSyncExternalStore so a light changing doesn't re-render
 * every tile on the dashboard.
 */
export class EntityStore {
  private entities: HassEntities = {};
  private listeners = new Set<Listener>();
  areas: Area[] = [];
  entityAreas: Record<string, string> = {};

  getAll = (): HassEntities => this.entities;
  get = (id: string | undefined): HassEntity | undefined => (id ? this.entities[id] : undefined);

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  setAll(entities: HassEntities) {
    this.entities = entities;
    this.emit();
  }

  patch(changes: HassEntity[]) {
    if (!changes.length) return;
    const next = { ...this.entities };
    for (const c of changes) next[c.entity_id] = c;
    this.entities = next;
    this.emit();
  }

  setAreas(areas: Area[], entityAreas: Record<string, string>) {
    this.areas = areas;
    this.entityAreas = entityAreas;
    this.emit();
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }
}
