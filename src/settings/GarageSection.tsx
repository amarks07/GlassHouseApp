import { Pressable, View } from 'react-native';

import { isPresenceEntity } from '@/automation/garageAuto';
import { useGarageAutomation } from '@/automation/useGarageAutomation';
import { Button, Segmented, Spinner, T, Toggle } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { Divider } from '@/components/rows';
import { Card, Row } from '@/components/SettingsKit';
import { nameOf, relativeTime } from '@/ha/format';
import { useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { PhonePresenceRows } from '@/presence/PhonePresenceRows';
import { AWAY } from '@/presence/presence';
import { presenceSupported } from '@/presence/task';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

const placeLabel = (state: string | undefined) => (state === 'home' ? 'Home' : state === AWAY ? 'Away' : !state || state === 'unknown' || state === 'unavailable' ? 'Location unknown' : state);

/**
 * Settings → Garage automation. Everything here is saved to Home Assistant as an automation
 * (see GarageAutomationSync), so the door opens and closes with Haus Marks closed.
 */
export function GarageSection() {
  const { settings, update } = useSettings();
  const { status } = useHass();
  const entities = useAllEntities();
  const p = usePalette();
  const { isPhone } = useLayoutMetrics();
  const g = useGarageAutomation();
  const live = status === 'connected';
  // Home Assistant names the automation's entity from its alias; find it by the id we gave it
  const automation = g.id ? Object.values(entities).find((e) => e.entity_id.startsWith('automation.') && e.attributes.id === g.id) : undefined;

  const covers = Object.values(entities).filter(
    (e) => e.entity_id.startsWith('cover.') && ['garage', 'gate', 'door', undefined].includes(e.attributes.device_class as string | undefined),
  );
  const people = Object.values(entities)
    .filter((e) => isPresenceEntity(e.entity_id, e.attributes))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const doors = settings.garageAutoEntities;
  const toggleDoor = (id: string) => update({ garageAutoEntities: doors.includes(id) ? doors.filter((d) => d !== id) : [...doors, id] });

  const synced = g.synced;
  const saving = live && !!g.config && synced?.sig !== g.sig && !synced?.error;
  const lastRan = automation?.attributes.last_triggered as string | null | undefined;
  const status_: { tone: 'ok' | 'warn' | 'bad'; text: string } = !live
    ? { tone: 'warn', text: 'Connect to Home Assistant to save this' }
    : !g.person
      ? { tone: 'warn', text: 'Choose whose comings and goings below' }
      : doors.length === 0
        ? { tone: 'warn', text: 'Choose which garage door to control below' }
        : !settings.garageAutoOpen && !settings.garageAutoClose
          ? { tone: 'warn', text: 'Turn on opening or closing below' }
          : synced?.error && synced.sig === g.sig
            ? { tone: 'bad', text: `Couldn't save to Home Assistant: ${synced.error}` }
            : saving
              ? { tone: 'warn', text: 'Saving to Home Assistant…' }
              : automation?.state === 'off'
                ? { tone: 'warn', text: 'Turned off in Home Assistant. Turn it back on there under Automations.' }
                : { tone: 'ok', text: `Running in Home Assistant, even with Haus Marks closed${lastRan ? ` · last ran ${relativeTime(lastRan)}` : ''}` };
  const dot = status_.tone === 'ok' ? colors.green : status_.tone === 'bad' ? colors.red : colors.orange;

  return (
    <>
      <Card>
        <Row
          first
          title="Open and close the garage when I come and go"
          hint="Saved in Home Assistant as an automation, so it works when Haus Marks is closed."
          right={<Toggle value={settings.garageAutoEnabled} onChange={(v) => update({ garageAutoEnabled: v })} />}
        />
        {settings.garageAutoEnabled && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 }} accessibilityLiveRegion="polite">
            {saving ? <Spinner /> : <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot }} />}
            <T v="caption" style={{ flex: 1, color: status_.tone === 'bad' ? colors.red : undefined }}>
              {status_.text}
            </T>
            {status_.tone === 'bad' && <Button label="Try again" icon="refresh" onPress={() => update({ garageAutoSynced: { id: synced?.id ?? null, sig: 'retry' } })} />}
          </View>
        )}
      </Card>

      <Card title="Whose comings and goings?">
        <T v="caption" style={{ marginBottom: 10 }}>
          Home Assistant opens the door when this person gets home. It needs to know where their phone is: turn on “Report this phone&apos;s location” in Haus Marks on that phone, or use the Home Assistant app.
        </T>
        {people.length === 0 ? (
          <T v="caption">{live ? 'No people or phones found in Home Assistant yet.' : 'Connect to Home Assistant to see people.'}</T>
        ) : (
          <View accessibilityRole="radiogroup" accessibilityLabel="Whose comings and goings">
            {people.map((e, i) => {
              const selected = g.person === e.entity_id;
              return (
                <View key={e.entity_id}>
                  {i > 0 && <Divider />}
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={`${nameOf(e)}, ${placeLabel(e.state)}`}
                    onPress={() => update({ garageAutoPerson: e.entity_id })}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 8 }}
                  >
                    <Icon name={e.entity_id.startsWith('person.') ? 'person' : 'phone'} size={20} color={p.icon} />
                    <View style={{ flex: 1 }}>
                      <T v="body">{nameOf(e)}</T>
                      <T v="caption">{placeLabel(e.state)}</T>
                    </View>
                    <View
                      style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: selected ? colors.green : p.textDim, backgroundColor: selected ? colors.green : 'transparent', alignItems: 'center', justifyContent: 'center' }}
                    >
                      {selected && <Icon name="check" size={14} color="#fff" />}
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}
      </Card>

      <Card title={presenceSupported ? 'This phone' : 'Phone locations'}>
        <PhonePresenceRows />
      </Card>

      <Card title="Which garage doors?">
        {covers.length === 0 ? (
          <T v="caption">No garage doors found in Home Assistant.</T>
        ) : (
          <>
            <T v="caption" style={{ marginBottom: 10 }}>
              Choose the door{covers.length > 1 ? 's' : ''} to open and close. Nothing happens until you pick at least one.
            </T>
            {covers.map((c, i) => (
              <Row
                key={c.entity_id}
                first={i === 0}
                title={nameOf(c)}
                hint={`${c.entity_id} · ${c.state}`}
                right={<Toggle value={doors.includes(c.entity_id)} onChange={() => toggleDoor(c.entity_id)} />}
              />
            ))}
          </>
        )}
      </Card>

      <Card title="Behavior">
        <Row first title="Open when I arrive" hint="Only if it's closed" right={<Toggle value={settings.garageAutoOpen} onChange={(v) => update({ garageAutoOpen: v })} />} />
        <Row title="Close when I leave" hint="Only if it's open" right={<Toggle value={settings.garageAutoClose} onChange={(v) => update({ garageAutoClose: v })} />} />
        <Row
          title="Away for at least"
          stack={isPhone}
          hint="Arriving only opens the door after you've been gone this long, so GPS drift at home can't open it"
          right={
            <Segmented<string>
              style={isPhone ? undefined : { width: 230 }}
              value={String(settings.garageAutoMinAway)}
              onChange={(v) => update({ garageAutoMinAway: Number(v) })}
              options={[
                { value: '2', label: '2m' },
                { value: '5', label: '5m' },
                { value: '10', label: '10m' },
                { value: '30', label: '30m' },
              ]}
            />
          }
        />
        <T v="caption" style={{ marginTop: 8 }}>
          “Home” is Home Assistant&apos;s Home zone. Change its size in Home Assistant under Settings → Areas, labels &amp; zones.
        </T>
      </Card>
    </>
  );
}
