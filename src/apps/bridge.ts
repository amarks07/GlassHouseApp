import { useCallback, useEffect, useRef } from 'react';

import { useHass } from '@/ha/HomeAssistantProvider';
import { useSheets } from '@/sheets/context';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { entityAllowed, serviceAllowed, type AppMode, type InstalledApp } from './manifest';

/**
 * Host side of the Haus Marks app bridge (protocol in docs/EXTERNAL_APPS.md).
 *
 * App → host:  { gh: 1, id, type, payload }
 * Host → app:  { gh: 1, id, ok: true, result } | { gh: 1, id, ok: false, error }
 *              { gh: 1, event: 'state' | 'theme' | 'todo', payload }
 *
 * Everything an app can see or do is limited to the permissions approved at install.
 */
export type Post = (msg: unknown) => void;

/** One item of a Home Assistant to-do list, as the `todo` event carries it. */
interface TodoItem {
  uid: string;
  summary: string;
  status: 'needs_action' | 'completed';
  due?: string;
  description?: string;
}

interface Request {
  gh: 1;
  id: string;
  type: string;
  payload?: Record<string, unknown>;
}

export function useAppBridge(app: InstalledApp, mode: AppMode, size: { w: number; h: number } | undefined, post: Post, onClose?: () => void) {
  const { store, status, callService, subscribeMessage } = useHass();
  const sheets = useSheets();
  const p = usePalette();
  const subscribed = useRef(new Set<string>());
  const latest = useRef({ post, p, size });
  useEffect(() => {
    latest.current = { post, p, size };
  });
  const m = app.manifest;

  const theme = useCallback(
    () => ({
      scheme: latest.current.p.scheme,
      colors: {
        text: latest.current.p.text,
        textDim: latest.current.p.textDim,
        surface: latest.current.p.surface,
        surfaceStrong: latest.current.p.surfaceStrong,
        border: latest.current.p.border,
        accent: colors.blue,
        success: colors.green,
        warning: colors.orange,
        danger: colors.red,
      },
      radius: 22,
      fontFamily: 'system-ui, -apple-system, Roboto, "Segoe UI", sans-serif',
    }),
    [],
  );

  // push theme changes (light/dark) to the app
  useEffect(() => {
    latest.current.post({ gh: 1, event: 'theme', payload: theme() });
  }, [p.scheme, theme]);

  // push state changes for entities the app subscribed to
  useEffect(() => {
    const prev = new Map<string, unknown>();
    return store.subscribe(() => {
      const all = store.getAll();
      for (const id of subscribed.current) {
        const e = all[id];
        if (prev.get(id) === e) continue;
        prev.set(id, e);
        if (e) latest.current.post({ gh: 1, event: 'state', payload: { entity_id: id, state: e.state, attributes: e.attributes, last_changed: e.last_changed } });
      }
    });
  }, [store]);

  // To-do items aren't in the entity's state, so they have their own feed. It is opened again for
  // every list the app follows when the connection changes (subscribeMessage changes with it).
  const todoIds = useRef(new Set<string>());
  const todoFeed = useRef<{ open: (id: string) => Promise<void>; close: (id: string) => void } | null>(null);
  useEffect(() => {
    const feeds = new Map<string, { off?: () => void }>();
    const close = (id: string) => {
      feeds.get(id)?.off?.();
      feeds.delete(id);
    };
    const open = async (id: string) => {
      close(id); // asking again (the page reloaded) sends the whole list again
      const feed: { off?: () => void } = {};
      feeds.set(id, feed);
      const off = await subscribeMessage<{ items: TodoItem[] }>(
        (msg) => feeds.get(id) === feed && latest.current.post({ gh: 1, event: 'todo', payload: { entity_id: id, items: msg.items } }),
        { type: 'todo/item/subscribe', entity_id: id },
      );
      if (feeds.get(id) === feed) feed.off = off;
      else off();
    };
    todoFeed.current = { open, close };
    // a list that can't be opened now is asked for again on the next connection
    todoIds.current.forEach((id) => open(id).catch(() => {}));
    return () => [...feeds.keys()].forEach(close);
  }, [subscribeMessage]);

  return useCallback(
    async (raw: unknown) => {
      let req: Request;
      try {
        req = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Request;
      } catch {
        return;
      }
      if (!req || req.gh !== 1 || typeof req.id !== 'string' || typeof req.type !== 'string') return;
      const reply = (result: unknown) => latest.current.post({ gh: 1, id: req.id, ok: true, result });
      const fail = (error: string) => latest.current.post({ gh: 1, id: req.id, ok: false, error });
      const pl = req.payload ?? {};
      const states = (ids: string[]) =>
        Object.fromEntries(
          ids
            .filter((id) => entityAllowed(m, id) && store.getAll()[id])
            .map((id) => {
              const e = store.getAll()[id];
              return [id, { entity_id: id, state: e.state, attributes: e.attributes, last_changed: e.last_changed }];
            }),
        );

      try {
        switch (req.type) {
          case 'ready':
            return reply({ appId: m.id, mode, size: latest.current.size, theme: theme(), demo: status === 'demo', locale: Intl.DateTimeFormat().resolvedOptions().locale });
          case 'getStates': {
            const ids = Array.isArray(pl.entityIds) ? pl.entityIds.map(String) : Object.keys(store.getAll());
            return reply(states(ids));
          }
          case 'subscribe': {
            const ids = (Array.isArray(pl.entityIds) ? pl.entityIds.map(String) : []).filter((id) => entityAllowed(m, id));
            ids.forEach((id) => subscribed.current.add(id));
            return reply(states(ids));
          }
          case 'unsubscribe':
            (Array.isArray(pl.entityIds) ? pl.entityIds.map(String) : []).forEach((id) => subscribed.current.delete(id));
            return reply(true);
          case 'subscribeTodo': {
            const id = String(pl.entityId ?? '');
            if (!id.startsWith('todo.') || !entityAllowed(m, id)) return fail(`${id || 'that list'} isn't in this app's permissions`);
            todoIds.current.add(id);
            await todoFeed.current?.open(id);
            return reply(true);
          }
          case 'unsubscribeTodo': {
            const id = String(pl.entityId ?? '');
            todoIds.current.delete(id);
            todoFeed.current?.close(id);
            return reply(true);
          }
          case 'callService': {
            const domain = String(pl.domain ?? '');
            const service = String(pl.service ?? '');
            const data = (pl.data && typeof pl.data === 'object' ? pl.data : {}) as Record<string, unknown>;
            const check = serviceAllowed(m, domain, service, data);
            if (!check.ok) return fail(check.reason);
            await callService(domain, service, data);
            return reply(true);
          }
          case 'openCamera': {
            const id = String(pl.entityId ?? '');
            if (!m.permissions.cameras || !id.startsWith('camera.')) return fail('this app may not open cameras');
            sheets.open({ kind: 'camera', entityId: id, reason: m.name });
            return reply(true);
          }
          case 'notify': {
            const title = String(pl.title ?? m.name).slice(0, 80);
            const message = pl.message === undefined ? undefined : String(pl.message).slice(0, 300);
            sheets.open({ kind: 'alert', title, message, icon: 'puzzle', color: m.color, autoCloseSec: 15 });
            return reply(true);
          }
          case 'close':
            if (mode === 'popup') onClose?.();
            return reply(mode === 'popup');
          default:
            return fail(`unknown request "${req.type}"`);
        }
      } catch (e) {
        // Home Assistant rejects with { code, message }, not an Error
        const message = (e as { message?: unknown } | null)?.message;
        return fail(typeof message === 'string' && message ? message : 'request failed');
      }
    },
    [m, mode, status, store, callService, sheets, theme, onClose],
  );
}
