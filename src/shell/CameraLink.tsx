import { useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import { useEffect } from 'react';

import { useSheets } from '@/sheets/context';

/**
 * Opens a camera's live view from a link — a detection notification's
 * "glasshouse://cameras?open=camera.front_door_fluent" — then clears the parameter so going
 * back to Cameras doesn't open it again.
 */
export function CameraLink() {
  const pathname = usePathname();
  const { open } = useGlobalSearchParams<{ open?: string }>();
  const sheets = useSheets();
  const router = useRouter();
  const target = pathname === '/cameras' && typeof open === 'string' && open.startsWith('camera.') ? open : null;
  useEffect(() => {
    if (!target) return;
    sheets.open({ kind: 'camera', entityId: target, reason: 'From a detection alert' });
    router.setParams({ open: undefined });
  }, [target, sheets, router]);
  return null;
}
