import { useHaptic } from '@/components/controls';
import { useEntity, useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { openDeviceMenu, useSheets } from '@/sheets/context';
import { buttonCommand, isMoving } from './groupActions';

/**
 * The one rule for every device on a dashboard: `press` (tap) does its action — lock / unlock,
 * open / close, on / off, run — and `hold` opens its details. A lock or door that is already
 * on its way ignores taps, so a double tap can't send it straight back.
 */
export function useDeviceControl(entityId: string | undefined, title?: string) {
  const e = useEntity(entityId);
  const pending = useIsPending(entityId);
  const { callService } = useHass();
  const sheets = useSheets();
  const haptic = useHaptic();
  const state = e?.state;
  const domain = entityId?.split('.')[0];
  const busy = isMoving(state) || (pending && (domain === 'lock' || domain === 'cover'));
  return {
    e,
    state,
    busy,
    press: () => {
      if (!e || busy || state === 'unavailable') return;
      const cmd = buttonCommand({ action: 'entity', entityId }, state);
      if (!cmd) return;
      haptic('medium');
      return callService(cmd.domain, cmd.service, cmd.data);
    },
    hold: () => {
      if (entityId) openDeviceMenu(sheets, entityId, title);
    },
  };
}
