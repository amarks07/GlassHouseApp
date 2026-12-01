import { useCallback, useEffect, useRef } from 'react';

import { useHass } from '@/ha/HomeAssistantProvider';
import { useSheets } from '@/sheets/context';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { entityAllowed, serviceAllowed, type AppMode, type InstalledApp } from './manifest';

/**
 * Host side of the Glass House app bridge (protocol in docs/EXTERNAL_APPS.md).
 *
 * App → host:  { gh: 1, id, type, payload }
 * Host → app:  { gh: 1, id, ok: true, result } | { gh: 1, id, ok: false, error }
 *              { gh: 1, event: 'state' | 'theme', payload }
 *
 * Everything an app can see or do is limited to the permissions approved at install.
 */
export type Post = (msg: unknown) => void;

interface Request {
  gh: 1;
  id: string;
  type: string;
  payload?: Record<string, unknown>;
}

export function useAppBridge(app: InstalledApp, mode: AppMode, size: { w: number; h: number } | undefined, post: Post, onClose?: () => void) {
  const { store, status, callService } = useHass();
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
        return fail(e instanceof Error ? e.message : 'request failed');
      }
    },
    [m, mode, status, store, callService, sheets, theme, onClose],
  );
}
