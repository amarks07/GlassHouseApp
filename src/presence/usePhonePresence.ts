import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import { requestGeofencePermission } from '@/automation/garage';
import { useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { useSettings } from '@/state/settings';
import { AWAY, clampRadius, displayName, distanceM, helperName, HOME, remoteProblem, worksAway } from './presence';
import { loadPresenceLog, presenceSupported, reportPresence, type PresenceLogEntry } from './task';

/**
 * This phone's home / away reporting (Security → phone locations). Turning it on asks for
 * "Allow all the time" location, makes the phone's entity in Home Assistant (once), sets it
 * from where the phone is now, and starts the geofence (SystemEffects keeps it running).
 */
export function usePhonePresence() {
  const { settings, update } = useSettings();
  const { status, sendMessage, callService } = useHass();
  const entities = useAllEntities();
  const p = settings.phonePresence ?? { enabled: false, entityId: null, owner: '', home: null, radius: 150 };
  const zone = entities['zone.home'];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<PresenceLogEntry[]>([]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!presenceSupported) return;
    let alive = true;
    loadPresenceLog().then((l) => alive && setLog(l));
    return () => {
      alive = false;
    };
  }, [tick, p.enabled]);

  const enable = async (owner: string) => {
    setBusy(true);
    setError(null);
    try {
      if (status !== 'connected') throw new Error('Connect to Home Assistant first.');
      if (!zone) throw new Error('Home Assistant has no Home location. Set it in Settings → System → General.');
      const problem = await requestGeofencePermission();
      if (problem) throw new Error(problem.replace('the garage works', 'your location is reported'));
      const home = { latitude: Number(zone.attributes.latitude), longitude: Number(zone.attributes.longitude) };
      const radius = clampRadius(Number(zone.attributes.radius) || 150);

      // this phone's entity in Home Assistant (made once; kept if reporting is turned off)
      let entityId = p.entityId && entities[p.entityId] ? p.entityId : null;
      if (!entityId) {
        const made = await sendMessage<{ id: string }>({ type: 'input_select/create', name: helperName(owner), options: [HOME, AWAY], icon: 'mdi:cellphone-marker' });
        entityId = `input_select.${made.id}`;
        // show it as "Adam's phone" (the entity can take a moment to register)
        setTimeout(() => sendMessage({ type: 'config/entity_registry/update', entity_id: entityId, name: displayName(owner) }).catch(() => {}), 1500);
      }

      // where is the phone now?
      let now: typeof HOME | typeof AWAY = HOME;
      try {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        now = distanceM(pos.coords, home) <= radius ? HOME : AWAY;
      } catch {
        // no fix: assume home (you're setting it up) — the geofence corrects it
      }
      await callService('input_select', 'select_option', { entity_id: entityId, option: now });
      update({ phonePresence: { enabled: true, entityId, owner: owner.trim(), home, radius } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const disable = () => update({ phonePresence: { ...p, enabled: false } });

  /** report the current state again now (e.g. after fixing the away address) */
  const resend = async () => {
    if (!p.entityId) return;
    const state = entities[p.entityId]?.state === AWAY ? AWAY : HOME;
    await reportPresence(state, 'check');
    setTick((n) => n + 1);
  };

  return {
    supported: presenceSupported,
    settings: p,
    entityState: p.entityId ? entities[p.entityId]?.state : undefined,
    enable,
    disable,
    resend,
    busy,
    error,
    log,
    remoteUrl: settings.haRemoteUrl ?? '',
    /** the main address already reaches Home Assistant from anywhere: no second address needed */
    mainWorksAway: worksAway(settings.haUrl),
    remoteProblem: remoteProblem(settings.haRemoteUrl ?? ''),
  };
}

/** Check an away-from-home address: Home Assistant answers /api/ with this token. */
export async function testRemote(url: string, token: string): Promise<string | null> {
  const problem = remoteProblem(url);
  if (problem) return problem;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10_000);
    const res = await fetch(`${url.trim().replace(/\/+$/, '')}/api/`, { headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal });
    clearTimeout(t);
    if (res.status === 401) return 'Home Assistant answered but refused the token.';
    if (!res.ok) return `Got HTTP ${res.status} — is that the right address and port?`;
    return null;
  } catch (e) {
    return `Couldn't reach it (${e instanceof Error ? e.message : 'no answer'}). Try it on mobile data in your browser.`;
  }
}
