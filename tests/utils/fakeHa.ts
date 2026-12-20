/// <reference types="jest" />
/**
 * A pretend Home Assistant for tests of the connected (non-demo) code paths. Replaces
 * home-assistant-js-websocket: the connection answers websocket commands from `ha.handlers`
 * and serves the demo house's entities, and `fetch` answers REST calls from `ha.rest`.
 *
 *   jest.mock('home-assistant-js-websocket', () => require('../utils/fakeHa').wsModule);
 */
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';

import { applyDemoService, createDemoEntities, demoAreas, demoEntityAreas } from '@/ha/demo';

type Msg = Record<string, unknown> & { type: string };
type Handler = (msg: Msg) => unknown;
type RestHandler = (method: string, path: string, body: unknown) => unknown;

export const ERR_CANNOT_CONNECT = 1;
export const ERR_INVALID_AUTH = 2;

class FakeConnection {
  connected = true;
  closed = false;
  listeners: Record<string, ((c: unknown, data?: unknown) => void)[]> = {};
  subs: { msg: Msg; cb: (m: unknown) => void }[] = [];
  sent: Msg[] = [];

  addEventListener(ev: string, cb: (c: unknown, data?: unknown) => void) {
    (this.listeners[ev] ??= []).push(cb);
  }
  fire(ev: string, data?: unknown) {
    (this.listeners[ev] ?? []).forEach((cb) => cb(this, data));
  }
  async sendMessagePromise<T>(msg: Msg): Promise<T> {
    this.sent.push(msg);
    const h = ha.handlers[msg.type];
    if (!h) throw { code: 'unknown_command', message: `Unknown command ${msg.type}` };
    return (await h(msg)) as T;
  }
  async subscribeMessage<T>(cb: (m: T) => void, msg: Msg) {
    const sub = { msg, cb: cb as (m: unknown) => void };
    this.subs.push(sub);
    ha.onSubscribe?.(msg, cb as (m: unknown) => void);
    return async () => {
      this.subs = this.subs.filter((s) => s !== sub);
    };
  }
  /** push a message to everyone subscribed to `type` */
  emit(type: string, payload: unknown) {
    this.subs.filter((s) => s.msg.type === type).forEach((s) => s.cb(payload));
  }
  ping() {
    return ha.pingOk ? Promise.resolve() : new Promise(() => {});
  }
  reconnect() {
    this.fire('ready');
  }
  close() {
    this.closed = true;
    this.connected = false;
  }
}

export const ha = {
  entities: {} as HassEntities,
  conn: null as FakeConnection | null,
  connections: [] as FakeConnection[],
  /** what createConnection does: connect, or throw one of the ERR_ codes */
  connectError: null as unknown,
  pingOk: true,
  oauthRevoked: false,
  entityListeners: [] as ((e: HassEntities) => void)[],
  handlers: {} as Record<string, Handler>,
  userData: {} as Record<string, unknown>,
  tokenRequests: [] as Record<string, string>[],
  revoked: [] as string[],
  rest: {} as Record<string, RestHandler>,
  onSubscribe: null as null | ((msg: Msg, cb: (m: unknown) => void) => void),
  /** change entities as if Home Assistant reported new states */
  push(changes: HassEntity[]) {
    const next = { ...this.entities };
    for (const c of changes) next[c.entity_id] = c;
    this.entities = next;
    this.entityListeners.forEach((l) => l(next));
  },
  reset() {
    this.entities = createDemoEntities();
    this.conn = null;
    this.connections = [];
    this.connectError = null;
    this.pingOk = true;
    this.oauthRevoked = false;
    this.entityListeners = [];
    this.onSubscribe = null;
    this.handlers = defaultHandlers();
    this.userData = {};
    this.tokenRequests = [];
    this.revoked = [];
    this.rest = defaultRest();
  },
};

function defaultHandlers(): Record<string, Handler> {
  return {
    'auth/current_user': () => ({ id: 'ha_user_1', name: 'Pat Owner', is_owner: true, is_admin: true }),
    // Home Assistant's per-user storage (one user in these tests)
    'frontend/get_user_data': (m) => ({ value: ha.userData[m.key as string] ?? null }),
    'frontend/set_user_data': (m) => {
      ha.userData[m.key as string] = m.value;
      return null;
    },
    'config/area_registry/list': () => demoAreas,
    'config/device_registry/list': () => [{ id: 'dev_garage', area_id: 'garage' }],
    'config/entity_registry/list': () => [
      ...Object.entries(demoEntityAreas).map(([entity_id, area_id]) => ({ entity_id, area_id, device_id: null })),
      { entity_id: 'cover.garage_door', area_id: null, device_id: 'dev_garage' },
      { entity_id: 'sensor.garage_door_battery', area_id: null, device_id: 'dev_garage', entity_category: 'diagnostic' },
      { entity_id: 'switch.hidden_thing', area_id: null, device_id: null, hidden_by: 'user' },
    ],
    'config/area_registry/create': (m) => ({ area_id: String(m.name).toLowerCase(), name: m.name }),
    'config/area_registry/update': () => ({}),
    'config/area_registry/delete': () => ({}),
    'config/device_registry/update': () => ({}),
    'config/entity_registry/update': () => ({}),
    call_service: (m) => {
      const target = m.target as { entity_id?: string | string[] } | undefined;
      const { changes } = applyDemoService(ha.entities, m.domain as string, m.service as string, { ...(m.service_data as object), entity_id: target?.entity_id });
      ha.push(changes);
      return { context: { id: 'ctx' } };
    },
    get_services: () => ({ notify: { mobile_app_pixel: {}, notify: {} }, input_select: { create: {} } }),
    get_panels: () => ({
      energy: { component_name: 'energy', url_path: 'energy', title: 'energy', icon: 'mdi:lightning-bolt' },
      map: { component_name: 'map', url_path: 'map', title: 'map', icon: 'mdi:map' },
      'hassio_ingress_frigate': { component_name: 'hassio', url_path: 'ccab4aaf_frigate', title: 'Frigate', icon: 'mdi:cctv' },
    }),
    'camera/stream': (m) => ({ url: `/api/hls/${m.entity_id}/master_playlist.m3u8` }),
    'camera/capabilities': () => ({ frontend_stream_types: ['hls', 'web_rtc'] }),
    'camera/webrtc/get_client_config': () => ({ configuration: { iceServers: [] } }),
    'media_source/browse_media': (m) => ({
      title: 'Media',
      media_content_id: m.media_content_id ?? 'media-source://media_source',
      can_expand: true,
      children: [
        { title: 'Photos', media_content_id: 'media-source://media_source/local/photos', media_class: 'directory', can_expand: true, can_play: false },
        { title: 'beach.jpg', media_content_id: 'media-source://media_source/local/beach.jpg', media_class: 'image', media_content_type: 'image/jpeg', can_expand: false, can_play: true },
      ],
    }),
    'media_source/resolve_media': (m) => ({ url: `/media/${String(m.media_content_id).split('/').pop()}?authSig=x`, mime_type: 'image/jpeg' }),
    'media_source/local_source/remove': () => ({}),
    'input_select/create': (m) => ({ id: m.name, name: m.name }),
    'input_text/create': (m) => {
      const id = String(m.name).toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const now = new Date().toISOString();
      ha.push([{ entity_id: `input_text.${id}`, state: String(m.initial ?? ''), attributes: { friendly_name: m.name, mode: m.mode }, last_changed: now, last_updated: now, context: { id: 'c', parent_id: null, user_id: null } } as HassEntity]);
      return { id, name: m.name };
    },
    get_states: () => Object.values(ha.entities),
    'calendar/event/create': () => ({}),
    'calendar/event/delete': () => ({}),
  };
}

function defaultRest(): Record<string, RestHandler> {
  return {
    '/api/calendars': () => [
      { entity_id: 'calendar.family', name: 'Family' },
      { entity_id: 'calendar.work', name: 'Work' },
    ],
    '/api/calendars/': () => {
      const d = new Date();
      const day = (h: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h).toISOString();
      return [
        { summary: 'Standup', start: { dateTime: day(9) }, end: { dateTime: day(10) }, uid: 'u1' },
        { summary: 'Holiday', start: { date: new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString().slice(0, 10) }, end: { date: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).toISOString().slice(0, 10) }, uid: 'u2' },
      ];
    },
    '/api/config/automation/config/': () => ({ result: 'ok' }),
    '/api/': () => ({ message: 'API running.' }),
    // signing in with Home Assistant (src/ha/auth.ts)
    '/.well-known/oauth-authorization-server': () => ({ code_challenge_methods_supported: ['S256'] }),
    '/auth/token': (_m: string, _p: string, body: unknown) => {
      ha.tokenRequests.push(body as Record<string, string>);
      return { access_token: 'oauth-access', expires_in: 1800, refresh_token: 'oauth-refresh', token_type: 'Bearer' };
    },
    '/auth/revoke': (_m: string, _p: string, body: unknown) => {
      ha.revoked.push((body as { token: string }).token);
      return {};
    },
  };
}

/** The mock module for home-assistant-js-websocket. */
export const wsModule = {
  ERR_CANNOT_CONNECT,
  ERR_INVALID_AUTH,
  createLongLivedTokenAuth: (hassUrl: string, access_token: string) => ({ data: { hassUrl, access_token }, accessToken: access_token, expired: false }),
  /** a Home Assistant sign-in (OAuth); `ha.oauthRevoked` makes connecting fail like a revoked one */
  Auth: class {
    data: Record<string, unknown>;
    constructor(data: Record<string, unknown>) {
      this.data = data;
    }
    get accessToken() {
      return this.data.access_token as string;
    }
    get expired() {
      return false;
    }
    async refreshAccessToken() {}
  },
  createConnection: async (o?: { auth?: { data?: { refresh_token?: string } } }) => {
    if (ha.connectError !== null) throw ha.connectError;
    if (o?.auth?.data?.refresh_token && ha.oauthRevoked) throw ERR_INVALID_AUTH;
    const c = new FakeConnection();
    ha.conn = c;
    ha.connections.push(c);
    return c;
  },
  subscribeEntities: (_c: unknown, cb: (e: HassEntities) => void) => {
    ha.entityListeners.push(cb);
    cb(ha.entities);
    return () => {
      ha.entityListeners = ha.entityListeners.filter((l) => l !== cb);
    };
  },
};

/** fetch stand-in that answers from ha.rest (longest matching path prefix wins). */
export const fakeFetch = jest.fn(async (input: string, init: { method?: string; body?: string } = {}) => {
  const url = new URL(input);
  const path = url.pathname;
  const key = Object.keys(ha.rest)
    .filter((k) => path === k || (k.endsWith('/') && path.startsWith(k)))
    .sort((a, b) => b.length - a.length)[0];
  if (!key) return new Response('not found', { status: 404 });
  try {
    let body: unknown = init.body;
    if (typeof init.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = Object.fromEntries(new URLSearchParams(init.body)); // a form (sign-in)
      }
    }
    const out = await ha.rest[key](init.method ?? 'GET', path + url.search, body);
    if (out instanceof Response) return out;
    return new Response(JSON.stringify(out), { status: 200, headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(String(e), { status: (e as { status?: number }).status ?? 500 });
  }
});

ha.reset();
