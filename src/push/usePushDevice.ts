import { useCallback, useEffect, useRef, useState } from 'react';

import { useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { useSettings } from '@/state/settings';
import { isPushToken, PUSH_COMMAND, pushDevices, pushHelperName } from './push';
import { deviceLabel, getPushToken, pushSupported } from './register';

/**
 * This device's Haus Marks push registration: a token kept in a Home Assistant text helper
 * that the alert automations read. Also lists every registered device and whether Home
 * Assistant has the push command yet.
 */
export function usePushDevice(services: Record<string, Record<string, unknown>> | undefined) {
  const { status, sendMessage, callService } = useHass();
  const entities = useAllEntities();
  const { settings, update } = useSettings();
  const push = settings.push ?? { enabled: false, entityId: null };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = status === 'connected';

  const devices = pushDevices(Object.keys(entities)).filter((id) => isPushToken(entities[id]?.state));
  const hasCommand = !!services?.rest_command?.[PUSH_COMMAND];
  const mine = push.entityId && entities[push.entityId] ? push.entityId : null;
  const registered = push.enabled && !!mine && isPushToken(entities[mine]?.state);

  const setToken = useCallback((entityId: string, value: string) => callService('input_text', 'set_value', { entity_id: entityId, value }), [callService]);

  const enable = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const token = await getPushToken(true);
      let entityId = mine;
      if (!entityId) {
        const made = await sendMessage<{ id: string }>({ type: 'input_text/create', name: pushHelperName(deviceLabel()), min: 0, max: 255, mode: 'text', icon: 'mdi:cellphone-message' });
        entityId = `input_text.${made.id}`;
        // the new entity takes a moment to appear
        await new Promise((r) => setTimeout(r, 1200));
      }
      await setToken(entityId, token);
      update({ push: { enabled: true, entityId } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      throw e;
    } finally {
      setBusy(false);
    }
  }, [mine, sendMessage, setToken, update]);

  const disable = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      if (mine) await setToken(mine, '');
      update({ push: { enabled: false, entityId: mine } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [mine, setToken, update]);

  // keep the token current (Android can issue a new one); never asks for permission here
  const checked = useRef(false);
  useEffect(() => {
    if (!live || !push.enabled || !mine || !pushSupported || checked.current) return;
    checked.current = true;
    getPushToken(false)
      .then((token) => (entities[mine]?.state !== token ? setToken(mine, token) : undefined))
      .catch(() => {});
  }, [live, push.enabled, mine, entities, setToken]);

  /** A test notification to every Haus Marks device. */
  const test = useCallback(
    async (link?: string) => {
      const tokens = devices.map((id) => entities[id]!.state);
      await callService('rest_command', PUSH_COMMAND, {
        messages: tokens.map((to) => ({ to, title: 'Haus Marks camera alerts', body: 'Test alert · tap to watch live', channelId: 'camera-alerts', priority: 'high', sound: 'default', data: { url: link ?? '' } })),
      });
    },
    [devices, entities, callService],
  );

  return { supported: pushSupported, live, busy, error, devices, hasCommand, registered, enable, disable, test, deviceName: deviceLabel() };
}
