import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { addItem, BREAKPOINTS, collides, compact, DEFAULT_COLUMNS, findFreeSpot, PHONE_COLUMNS, reflow, removeItem, resizeItem, scaleLayout, scaleSize, type Breakpoint, type GridItem } from '@/layout/engine';
import { loadJSON, saveJSON } from './storage';
import { useSettings } from './settings';

export type WidgetType =
  | 'light'
  | 'lightGroup'
  | 'lightFaders'
  | 'buttonList'
  | 'camera'
  | 'lock'
  | 'cover'
  | 'outlet'
  | 'climate'
  | 'weather'
  | 'scenes'
  | 'app'
  | 'entity'
  | 'group'
  | 'externalApp';

export type TapAction = 'toggle' | 'popup' | 'none';

/** What a button in a widget group does when tapped. */
export type GroupButtonAction = 'entity' | 'service' | 'panel';

export interface GroupButton {
  id: string;
  action: GroupButtonAction;
  /** shown on the button; defaults to the entity's name */
  label?: string;
  /** IconName; defaults to one that fits the entity */
  icon?: string;
  /** fill color while the entity is on */
  color?: string;
  /** 'entity': the thing to toggle / run. 'service': optional target. */
  entityId?: string;
  /** 'service': "domain.service", e.g. "light.turn_on" */
  service?: string;
  /** 'service': extra service data as JSON text */
  data?: string;
  /** 'panel': HA panel path, add-on ingress path or URL */
  path?: string;
}

export interface WidgetConfig {
  id: string;
  type: WidgetType;
  entityId?: string;
  entityIds?: string[];
  title?: string;
  /** app tiles: HA panel path (e.g. "/frigate"), add-on ingress path or full URL */
  path?: string;
  icon?: string;
  color?: string;
  tapAction?: TapAction;
  /** widget groups: the buttons, in order */
  buttons?: GroupButton[];
  /** external app widgets: the installed app's id */
  appId?: string;
  /** marked high priority in "Organize it for me": shown bigger and first */
  /** thermostat tile: which controls it shows (mode, fan, preset); default mode + fan */
  climateControls?: ('mode' | 'fan' | 'preset')[];
  priority?: boolean;
  /** weather widgets: which forecast to show ('auto' picks by tile size) */
  forecast?: 'auto' | 'none' | 'hourly' | 'daily' | 'both';
}

export interface Dashboard {
  id: string;
  name: string;
  widgets: Record<string, WidgetConfig>;
  /** wall (8 col) is the source of truth; phone/tablet are stored only once customized */
  layouts: { wall: GridItem[]; tablet?: GridItem[]; phone?: GridItem[] };
  /** layouts made with "Organize it for me" sit centred on the screen (vertically too) */
  centered?: Partial<Record<Breakpoint, boolean>>;
  /** column count each stored layout was arranged at (missing = 8, phone = 2), so a column change can rescale it */
  layoutCols?: Partial<Record<Breakpoint, number>>;
}

const storedCols = (d: Dashboard, bp: Breakpoint) => d.layoutCols?.[bp] ?? (bp === 'phone' ? PHONE_COLUMNS : DEFAULT_COLUMNS);

/** Store a layout for a breakpoint along with the column count it was made at. */
function withLayout(d: Dashboard, bp: Breakpoint, items: GridItem[] | undefined, cols: number): Dashboard {
  return { ...d, layouts: { ...d.layouts, [bp]: items } as Dashboard['layouts'], layoutCols: { ...d.layoutCols, [bp]: cols } };
}

export interface Stored {
  dashboards: Dashboard[];
  activeId: string;
}

const w = (c: WidgetConfig) => c;

export function createDefaultDashboard(): Dashboard {
  const widgets = [
    w({ id: 'cam_front', type: 'camera', entityId: 'camera.front_door' }),
    w({ id: 'weather', type: 'weather', entityId: 'weather.home' }),
    w({ id: 'scenes', type: 'scenes', entityIds: ['scene.morning', 'scene.movie', 'scene.away', 'scene.bedtime'], title: 'Scenes' }),
    w({ id: 'light_living', type: 'light', entityId: 'light.living_room' }),
    w({ id: 'lock_front', type: 'lock', entityId: 'lock.front_door' }),
    w({ id: 'garage', type: 'cover', entityId: 'cover.garage_door' }),
    w({ id: 'cam_drive', type: 'camera', entityId: 'camera.driveway' }),
    w({ id: 'downstairs', type: 'lightGroup', title: 'Downstairs', entityIds: ['light.kitchen', 'light.hallway', 'light.office', 'light.porch'] }),
    w({ id: 'climate', type: 'climate', entityId: 'climate.thermostat' }),
    w({ id: 'app_frigate', type: 'app', title: 'Frigate', path: '/frigate', icon: 'cam', color: '#3b82f6' }),
    w({ id: 'app_nodered', type: 'app', title: 'Node-RED', path: '/a0d7b954_nodered', icon: 'flow', color: '#e5484d' }),
    w({ id: 'light_porch', type: 'light', entityId: 'light.porch' }),
    w({ id: 'lock_back', type: 'lock', entityId: 'lock.back_door' }),
    w({ id: 'light_office', type: 'light', entityId: 'light.office' }),
    w({ id: 'cam_back', type: 'camera', entityId: 'camera.backyard' }),
    w({
      id: 'group_evening',
      type: 'group',
      title: 'Evening',
      buttons: [
        { id: 'g1', action: 'entity', entityId: 'light.porch', label: 'Porch', color: '#ffb340' },
        { id: 'g2', action: 'entity', entityId: 'scene.movie', label: 'Movie' },
        { id: 'g3', action: 'entity', entityId: 'lock.back_door', label: 'Back door' },
        { id: 'g4', action: 'entity', entityId: 'cover.garage_door', label: 'Garage' },
      ],
    }),
  ];
  const wall: GridItem[] = [
    { id: 'cam_front', x: 0, y: 0, w: 4, h: 3 },
    { id: 'weather', x: 4, y: 0, w: 2, h: 2 },
    { id: 'scenes', x: 6, y: 0, w: 2, h: 2 },
    { id: 'light_living', x: 4, y: 2, w: 2, h: 2 },
    { id: 'lock_front', x: 6, y: 2, w: 2, h: 1 },
    { id: 'garage', x: 6, y: 3, w: 2, h: 1 },
    { id: 'cam_drive', x: 0, y: 3, w: 2, h: 2 },
    { id: 'downstairs', x: 2, y: 3, w: 2, h: 2 },
    { id: 'climate', x: 4, y: 4, w: 2, h: 1 },
    { id: 'app_frigate', x: 6, y: 4, w: 1, h: 1 },
    { id: 'app_nodered', x: 7, y: 4, w: 1, h: 1 },
    { id: 'light_porch', x: 0, y: 5, w: 2, h: 1 },
    { id: 'lock_back', x: 2, y: 5, w: 1, h: 1 },
    { id: 'light_office', x: 3, y: 5, w: 1, h: 1 },
    { id: 'cam_back', x: 4, y: 5, w: 4, h: 2 },
    { id: 'group_evening', x: 0, y: 6, w: 4, h: 2 },
  ];
  return { id: 'home', name: 'Home', widgets: Object.fromEntries(widgets.map((x) => [x.id, x])), layouts: { wall } };
}

const KEY = 'glass-home/dashboards/v1';
const initial: Stored = { dashboards: [createDefaultDashboard()], activeId: 'home' };

/** Phone tiles: compact rows, so pick sizes per widget type rather than scaling. */
function phoneSize(type: WidgetType | undefined, item: GridItem): { w: number; h: number } {
  switch (type) {
    case 'camera':
    case 'scenes':
    case 'group':
    case 'lightGroup':
      return { w: 2, h: 2 };
    case 'weather':
    case 'cover':
    case 'outlet':
    case 'climate':
      return { w: 2, h: 1 };
    case 'light':
      return item.w >= 2 && item.h >= 2 ? { w: 2, h: 2 } : { w: 1, h: 1 };
    default:
      return { w: 1, h: 1 };
  }
}

/** Layout for a breakpoint: stored if customized, otherwise derived from the wall layout. */
export function layoutFor(d: Dashboard, bp: Breakpoint, cols = DEFAULT_COLUMNS): GridItem[] {
  let items: GridItem[];
  if (bp === 'phone') {
    items = d.layouts.phone ?? reflow(d.layouts.wall, cols, (i) => phoneSize(d.widgets[i.id]?.type, i));
    if (d.layouts.phone) items = scaleLayout(items, storedCols(d, 'phone'), cols);
  } else if (bp === 'tablet' && d.layouts.tablet) {
    items = scaleLayout(d.layouts.tablet, storedCols(d, 'tablet'), cols);
  } else {
    // wall, and tablets that haven't been customized, follow the wall layout scaled to the current columns
    items = scaleLayout(d.layouts.wall, storedCols(d, 'wall'), cols);
  }
  items = compact(items.filter((i) => d.widgets[i.id]), cols);
  for (const id of Object.keys(d.widgets)) {
    if (!items.some((i) => i.id === id)) items = addItem(items, id, Math.min(2, cols), 1, cols);
  }
  return items;
}

interface DashboardsContextValue {
  dashboards: Dashboard[];
  active: Dashboard;
  setActive: (id: string) => void;
  setLayout: (bp: Breakpoint, items: GridItem[], opts?: { centered?: boolean }) => void;
  resetLayout: (bp: Breakpoint) => void;
  /** `at`: put it in this spot on that layout if it fits (e.g. you tapped an empty cell) */
  addWidget: (config: Omit<WidgetConfig, 'id'>, size: { w: number; h: number }, at?: { bp: Breakpoint; x: number; y: number }) => string;
  updateWidget: (id: string, patch: Partial<WidgetConfig>) => void;
  removeWidget: (id: string) => void;
  resizeWidget: (bp: Breakpoint, id: string, size: { w: number; h: number }) => void;
  addDashboard: (name: string) => void;
  /** copy a dashboard (widgets + layouts) under a new name; returns the new id, doesn't switch to it */
  duplicateDashboard: (id: string, name: string) => string;
  renameDashboard: (id: string, name: string) => void;
  removeDashboard: (id: string) => void;
  /** everything saved, for the signed-in user's profile (src/account/ProfileSync) */
  stored: Stored;
  /** saved dashboards have been read from this device */
  loaded: boolean;
  /** replace everything (from the profile; null = back to the starting dashboard) */
  replaceStored: (s: Stored | null) => void;
}

const Ctx = createContext<DashboardsContextValue | null>(null);

export function DashboardsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Stored>(initial);
  const [loaded, setLoaded] = useState(false);
  const { settings } = useSettings();
  const gridCols = settings.columns;
  const colsFor = useCallback((bp: Breakpoint) => (bp === 'phone' ? PHONE_COLUMNS : gridCols), [gridCols]);

  useEffect(() => {
    loadJSON(KEY, initial).then((s) => {
      setState(s.dashboards?.length ? s : initial);
      setLoaded(true);
    });
  }, []);

  const mutate = useCallback((fn: (s: Stored) => Stored) => {
    setState((prev) => {
      const next = fn(prev);
      saveJSON(KEY, next);
      return next;
    });
  }, []);

  const mutateActive = useCallback(
    (fn: (d: Dashboard) => Dashboard) =>
      mutate((s) => ({ ...s, dashboards: s.dashboards.map((d) => (d.id === s.activeId ? fn(d) : d)) })),
    [mutate],
  );

  const active = state.dashboards.find((d) => d.id === state.activeId) ?? state.dashboards[0];

  const value = useMemo<DashboardsContextValue>(
    () => ({
      dashboards: state.dashboards,
      active,
      setActive: (id) => mutate((s) => ({ ...s, activeId: id })),
      setLayout: (bp, items, opts) =>
        mutateActive((d) => {
          const next = withLayout(d, bp, items, colsFor(bp));
          return opts?.centered === undefined ? next : { ...next, centered: { ...d.centered, [bp]: opts.centered } };
        }),
      resetLayout: (bp) =>
        mutateActive((d) =>
          bp === 'wall'
            ? {
                ...d,
                layouts: { wall: createDefaultDashboard().layouts.wall.filter((i) => d.widgets[i.id]) },
                layoutCols: { wall: DEFAULT_COLUMNS },
                centered: { ...d.centered, wall: false },
              }
            : { ...d, layouts: { ...d.layouts, [bp]: undefined }, centered: { ...d.centered, [bp]: false } },
        ),
      addWidget: (config, size, at) => {
        const id = `${config.type}_${Date.now().toString(36)}`;
        mutateActive((d) => {
          let next: Dashboard = { ...d, widgets: { ...d.widgets, [id]: { ...config, id } } };
          BREAKPOINTS.forEach((bp) => {
            if (!d.layouts[bp]) return;
            const c = colsFor(bp);
            const sz = bp === 'phone' ? { w: Math.min(size.w, c), h: size.h } : scaleSize(size, c);
            const current = layoutFor(d, bp, c);
            let spot = findFreeSpot(current, sz.w, sz.h, c);
            if (at && at.bp === bp) {
              // the tapped cell, nudged left if the widget would run off the edge
              const want = { id, x: Math.max(0, Math.min(at.x, c - sz.w)), y: at.y, ...sz };
              if (!current.some((it) => collides(it, want))) spot = { x: want.x, y: want.y };
            }
            next = withLayout(next, bp, compact([...current, { id, ...spot, ...sz }], c), c);
          });
          return next;
        });
        return id;
      },
      updateWidget: (id, patch) =>
        mutateActive((d) => ({ ...d, widgets: { ...d.widgets, [id]: { ...d.widgets[id], ...patch } } })),
      removeWidget: (id) =>
        mutateActive((d) => {
          const widgets = { ...d.widgets };
          delete widgets[id];
          const layouts = { ...d.layouts };
          BREAKPOINTS.forEach((bp) => {
            const cur = layouts[bp];
            if (cur) layouts[bp] = removeItem(cur, id, storedCols(d, bp));
          });
          return { ...d, widgets, layouts: layouts as Dashboard['layouts'] };
        }),
      resizeWidget: (bp, id, size) =>
        mutateActive((d) => {
          const c = colsFor(bp);
          // resolve pushes overlapped tiles down (compact alone would leave them underneath)
          return withLayout(d, bp, resizeItem(layoutFor(d, bp, c), id, size.w, size.h, c), c);
        }),
      addDashboard: (name) =>
        mutate((s) => {
          const id = `dash_${Date.now().toString(36)}`;
          return { activeId: id, dashboards: [...s.dashboards, { id, name, widgets: {}, layouts: { wall: [] } }] };
        }),
      duplicateDashboard: (id, name) => {
        const copyId = `dash_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
        mutate((s) => {
          const src = s.dashboards.find((d) => d.id === id);
          if (!src) return s;
          const copy = { ...(JSON.parse(JSON.stringify(src)) as typeof src), id: copyId, name };
          return { ...s, dashboards: [...s.dashboards, copy] };
        });
        return copyId;
      },
      renameDashboard: (id, name) =>
        mutate((s) => ({ ...s, dashboards: s.dashboards.map((d) => (d.id === id ? { ...d, name } : d)) })),
      stored: state,
      loaded,
      replaceStored: (next) => mutate(() => (next?.dashboards?.length ? next : initial)),
      removeDashboard: (id) =>
        mutate((s) => {
          if (s.dashboards.length <= 1) return s;
          const dashboards = s.dashboards.filter((d) => d.id !== id);
          return { dashboards, activeId: s.activeId === id ? dashboards[0].id : s.activeId };
        }),
    }),
    [state, loaded, active, colsFor, mutate, mutateActive],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDashboards(): DashboardsContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useDashboards must be used inside DashboardsProvider');
  return ctx;
}
