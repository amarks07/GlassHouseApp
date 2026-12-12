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
  /** entity → device (for moving a whole device between rooms) */
  entityDevice: Record<string, string> = {};
  /** entities whose room is set on the entity itself rather than inherited from its device */
  entityOverride: Record<string, true> = {};
  /** entity registry category ("config" / "diagnostic") — device settings, not room devices */
  entityCategory: Record<string, string> = {};
  /** true once the first full entity list has arrived */
  loaded = false;
  /** entities with a service call in flight → last_updated when the call was made */
  private pending = new Map<string, string | undefined>();
  private pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();

  getAll = (): HassEntities => this.entities;
  get = (id: string | undefined): HassEntity | undefined => (id ? this.entities[id] : undefined);

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  isLoaded = () => this.loaded;
  isPending = (id: string | undefined) => (id ? this.pending.has(id) : false);

  reset() {
    this.entities = {};
    this.loaded = false;
    this.pending.clear();
    this.pendingTimers.forEach(clearTimeout);
    this.pendingTimers.clear();
    this.emit();
  }

  setAll(entities: HassEntities) {
    this.entities = entities;
    this.loaded = true;
    this.settlePending();
    this.emit();
  }

  patch(changes: HassEntity[]) {
    if (!changes.length) return;
    const next = { ...this.entities };
    for (const c of changes) next[c.entity_id] = c;
    this.entities = next;
    this.settlePending();
    this.emit();
  }

  /** Show a spinner on these entities until their state updates (or 10 s pass). */
  markPending(ids: string[]) {
    for (const id of ids) {
      this.pending.set(id, this.entities[id]?.last_updated);
      clearTimeout(this.pendingTimers.get(id));
      this.pendingTimers.set(
        id,
        setTimeout(() => {
          this.pending.delete(id);
          this.pendingTimers.delete(id);
          this.emit();
        }, 10_000),
      );
    }
    this.emit();
  }

  private settlePending() {
    for (const [id, stamp] of this.pending) {
      if (this.entities[id]?.last_updated !== stamp) {
        this.pending.delete(id);
        clearTimeout(this.pendingTimers.get(id));
        this.pendingTimers.delete(id);
      }
    }
  }

  setAreas(areas: Area[], entityAreas: Record<string, string>, entityDevice: Record<string, string> = this.entityDevice, entityOverride: Record<string, true> = this.entityOverride) {
    this.areas = areas;
    this.entityAreas = entityAreas;
    this.entityDevice = entityDevice;
    this.entityOverride = entityOverride;
    this.emit();
  }

  setEntityCategories(categories: Record<string, string>) {
    this.entityCategory = categories;
    this.emit();
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }
}
