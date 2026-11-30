import { createContext, useContext } from 'react';

export type SheetSpec =
  | { kind: 'light'; entityIds: string[]; groupId?: string; title?: string; selected?: string }
  | { kind: 'camera'; entityId: string }
  | { kind: 'panel'; title: string; path: string; color?: string; icon?: string }
  | { kind: 'addWidget' }
  | { kind: 'tileSettings'; widgetId: string };

export interface SheetsApi {
  open: (spec: SheetSpec) => void;
  close: () => void;
}

export const SheetsContext = createContext<SheetsApi>({ open: () => {}, close: () => {} });

export const useSheets = () => useContext(SheetsContext);
