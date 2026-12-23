/**
 * The car's own connection to Home Assistant. Android Auto can start Haus Marks with the phone
 * locked and no screen mounted, so this can't use HomeAssistantProvider: it reads the saved
 * settings and opens its own websocket for as long as the car screen is up.
 */
import { createConnection, ERR_INVALID_AUTH, subscribeEntities, type Connection } from 'home-assistant-js-websocket';

import { makeAuth, normalizeHaAddress } from '@/ha/HomeAssistantProvider';
import { EntityStore } from '@/ha/store';
import { urlsFor, worksAway } from '@/presence/presence';
import { defaultSettings, SETTINGS_KEY, type Settings } from '@/state/settings';
import { loadJSON } from '@/state/storage';
import type { CarCall, CarHome, CarProblem } from './model';

export const CONNECT_TIMEOUT_MS = 10_000;
export const RETRY_MS = 15_000;

/** The away-from-home address first (you're in the car), then the home one (in the garage, on Wi-Fi). */
export function carUrls(s: Pick<Settings, 'haUrl' | 'haRemoteUrl'>): string[] {
  return urlsFor('leave', normalizeHaAddress(s.haUrl), s.haRemoteUrl ?? '');
}

/** createConnection waits as long as the phone's network stack does; a car needs an answer sooner. */
async function connect(url: string, s: Settings): Promise<Connection> {
  let late = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const opening = createConnection({ auth: makeAuth(url, s.haAuth ?? s.haToken.trim()) });
  opening.then((c) => late && c.close()).catch(() => {});
  try {
    return await Promise.race([
      opening,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          late = true;
          reject(new Error('timeout'));
        }, CONNECT_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export class CarLink {
  readonly store = new EntityStore();
  online = false;
  problem: CarProblem | null = null;
  busy = false;
  private alarmCode: string | undefined;
  private conn: Connection | null = null;
  private stopped = false;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private unsubs: (() => void)[] = [];

  constructor(private onChange: () => void) {
    this.unsubs.push(this.store.subscribe(onChange));
  }

  home(): CarHome {
    return { entities: this.store.getAll(), isPending: this.store.isPending, online: this.online, alarmCode: this.alarmCode };
  }

  /** Connect with whatever is saved on the phone now; keeps trying until stop(). */
  async start(): Promise<void> {
    if (this.stopped || this.busy || this.conn) return;
    clearTimeout(this.retry);
    this.busy = true;
    this.onChange();
    const problem = await this.open();
    this.busy = false;
    if (this.stopped) return;
    this.problem = problem;
    // also when signed out: they may be signing in on the phone right now
    if (problem) this.retry = setTimeout(() => void this.start(), RETRY_MS);
    this.onChange();
  }

  private async open(): Promise<CarProblem | null> {
    const s = await loadJSON<Settings>(SETTINGS_KEY, defaultSettings);
    const urls = carUrls(s);
    if (!urls.length || !(s.haAuth || s.haToken.trim())) return 'signed-out';
    this.alarmCode = s.security?.code || undefined;
    for (const url of urls) {
      if (this.stopped) return null;
      try {
        const c = await connect(url, s);
        if (this.stopped) {
          c.close();
          return null;
        }
        this.attach(c);
        return null;
      } catch (e) {
        if (e === ERR_INVALID_AUTH) return 'rejected';
      }
    }
    return urls.some(worksAway) ? 'unreachable' : 'home-only';
  }

  private attach(c: Connection) {
    this.conn = c;
    this.online = true;
    c.addEventListener('ready', () => this.setOnline(true));
    // the library reconnects by itself (tunnels, dead spots); until then the last states stay up
    c.addEventListener('disconnected', () => this.setOnline(false));
    c.addEventListener('reconnect-error', (_c, e) => {
      if (e !== ERR_INVALID_AUTH) return;
      this.problem = 'rejected';
      this.setOnline(false);
    });
    this.unsubs.push(subscribeEntities(c, (ents) => this.store.setAll(ents)));
  }

  private setOnline(v: boolean) {
    if (this.stopped) return;
    this.online = v;
    this.onChange();
  }

  /** Runs a service. Throws when Home Assistant refuses it or can't be reached. */
  async call({ domain, service, data }: CarCall): Promise<void> {
    if (!this.conn || !this.online) throw new Error('offline');
    const { entity_id, ...service_data } = data;
    this.store.markPending([String(entity_id)]);
    await this.conn.sendMessagePromise({ type: 'call_service', domain, service, service_data, target: { entity_id } } as never);
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.retry);
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.conn?.close();
    this.conn = null;
    this.store.reset();
  }
}
