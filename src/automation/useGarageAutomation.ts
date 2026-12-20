import { useEffect, useMemo, useRef } from 'react';

import { useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { useSettings } from '@/state/settings';
import { garageAutomation, garagePerson, type GarageAutoPrefs } from './garageAuto';

/** The garage settings on this device, and the Home Assistant automation they make. */
export function useGarageAutomation() {
  const { settings } = useSettings();
  const entities = useAllEntities();
  const person = garagePerson(settings.garageAutoPerson, settings.phonePresence?.enabled ? settings.phonePresence.entityId : null);
  const prefs: GarageAutoPrefs = {
    enabled: settings.garageAutoEnabled,
    person,
    doors: settings.garageAutoEntities ?? [],
    open: settings.garageAutoOpen,
    close: settings.garageAutoClose,
    minAway: settings.garageAutoMinAway,
  };
  const personName = person ? String(entities[person]?.attributes.friendly_name ?? person.split('.')[1]) : '';
  const config = garageAutomation(prefs, personName);
  const sig = JSON.stringify(config);
  const id = config ? String(config.id) : null;
  // Home Assistant names the automation's entity from its alias; find it by the id we gave it
  const entity = useMemo(() => (id ? Object.values(entities).find((e) => e.entity_id.startsWith('automation.') && e.attributes.id === id) : undefined), [entities, id]);
  return { prefs, person, personName, config, sig, id, entity, synced: settings.garageAutoSynced };
}

/**
 * Keeps Home Assistant's garage automation in step with this device's settings: saves it when
 * they change (or on first connect after updating), and removes the old one when the person
 * changes or it's turned off. Mounted once, inside the Home Assistant provider.
 */
export function GarageAutomationSync() {
  const { update, loaded } = useSettings();
  const { status, apiSend } = useHass();
  const { config, sig, id, synced } = useGarageAutomation();
  const live = status === 'connected';
  const busy = useRef(false);
  // nothing to do when never set up, or already saved as it is
  const stale = loaded && live && (synced ? synced.sig !== sig || !!synced.error : config !== null);

  useEffect(() => {
    if (!stale || busy.current) return;
    let cancelled = false;
    const run = async () => {
      busy.current = true;
      try {
        if (synced?.id && synced.id !== id) await apiSend('DELETE', `/api/config/automation/config/${synced.id}`).catch(() => {});
        if (config && id) await apiSend('POST', `/api/config/automation/config/${id}`, config);
        if (!cancelled) update({ garageAutoSynced: { id, sig } });
      } catch (e) {
        if (!cancelled) update({ garageAutoSynced: { id: synced?.id ?? null, sig, error: e instanceof Error ? e.message : String(e) } });
      } finally {
        busy.current = false;
      }
    };
    run();
    return () => {
      cancelled = true;
    };
    // retry an error only when the settings change, Home Assistant reconnects, or on "Try again"
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, live, loaded, synced?.sig === 'retry']);

  return null;
}
