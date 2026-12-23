import { createContext, useContext } from 'react';

/** How long a press on a dashboard widget takes to count as a hold. The same everywhere. */
export const HOLD_MS = 450;

/**
 * What press-and-hold does on the dashboard widget (or row) around a control: opens its details.
 * Switches and buttons inside a widget read this, so holding them does the same as holding the
 * widget itself instead of nothing. Undefined outside dashboard widgets.
 */
export const HoldAction = createContext<(() => void) | undefined>(undefined);

export const useHoldAction = () => useContext(HoldAction);
