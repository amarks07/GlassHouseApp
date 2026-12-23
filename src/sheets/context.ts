import type { Breakpoint } from '@/layout/engine';
import type { CalEvent } from '@/calendar/dates';
import { createContext, useContext } from 'react';

export type SheetSpec =
  | { kind: 'light'; entityIds: string[]; groupId?: string; title?: string; selected?: string }
  | { kind: 'camera'; entityId: string; reason?: string; autoCloseSec?: number }
  | { kind: 'panel'; title: string; path: string; color?: string; icon?: string }
  | { kind: 'addWidget'; at?: { bp: Breakpoint; x: number; y: number } }
  | { kind: 'tileSettings'; widgetId: string }
  | { kind: 'newEvent'; date?: string }
  | { kind: 'event'; event: CalEvent }
  | { kind: 'alert'; title: string; message?: string; icon?: string; color?: string; autoCloseSec?: number }
  | { kind: 'notifications' }
  | { kind: 'externalApp'; appId: string }
  | { kind: 'thermostat'; entityId: string; widgetId?: string }
  | { kind: 'device'; entityId: string; title?: string }
  | { kind: 'rooms' };

export interface SheetsApi {
  open: (spec: SheetSpec) => void;
  close: () => void;
}

export const SheetsContext = createContext<SheetsApi>({ open: () => {}, close: () => {} });

export const useSheets = () => useContext(SheetsContext);

/* Whether a camera is open full-screen — phones only unlock rotation for that. */
let cameraOpen = false;
const cameraListeners = new Set<() => void>();
export function setCameraOpen(open: boolean) {
  if (open === cameraOpen) return;
  cameraOpen = open;
  cameraListeners.forEach((l) => l());
}
export const cameraOpenStore = {
  subscribe: (l: () => void) => {
    cameraListeners.add(l);
    return () => {
      cameraListeners.delete(l);
    };
  },
  get: () => cameraOpen,
};

/** A device's details: full controls for lights, thermostats and cameras, a menu for everything else. */
export function openDeviceMenu(api: SheetsApi, entityId: string, title?: string) {
  const domain = entityId.split('.')[0];
  if (domain === 'light') api.open({ kind: 'light', entityIds: [entityId], title });
  else if (domain === 'climate') api.open({ kind: 'thermostat', entityId });
  else if (domain === 'camera') api.open({ kind: 'camera', entityId });
  else api.open({ kind: 'device', entityId, title });
}
