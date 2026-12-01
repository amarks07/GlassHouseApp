import type { CalEvent } from '@/calendar/dates';
import { createContext, useContext } from 'react';

export type SheetSpec =
  | { kind: 'light'; entityIds: string[]; groupId?: string; title?: string; selected?: string }
  | { kind: 'camera'; entityId: string }
  | { kind: 'panel'; title: string; path: string; color?: string; icon?: string }
  | { kind: 'addWidget' }
  | { kind: 'tileSettings'; widgetId: string }
  | { kind: 'newEvent'; date?: string }
  | { kind: 'event'; event: CalEvent };

export interface SheetsApi {
  open: (spec: SheetSpec) => void;
  close: () => void;
}

export const SheetsContext = createContext<SheetsApi>({ open: () => {}, close: () => {} });

export const useSheets = () => useContext(SheetsContext);
