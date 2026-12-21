import { useEffect } from 'react';
import { Pressable, View } from 'react-native';

import { garageActive, isPresenceEntity, type CloseWhen } from '@/automation/garageAuto';
import { useGarageAutomation } from '@/automation/useGarageAutomation';
import { Button, Segmented, Spinner, T, Toggle } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { Divider } from '@/components/rows';
import { Card, Row } from '@/components/SettingsKit';
import { nameOf, relativeTime } from '@/ha/format';
import { useAllEntities, useEntity, useHass } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { PhonePresenceRows } from '@/presence/PhonePresenceRows';
import { AWAY } from '@/presence/presence';
import { presenceSupported } from '@/presence/task';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

const placeLabel = (state: string | undefined) => (state === 'home' ? 'Home' : state === AWAY ? 'Away' : !state || state === 'unknown' || state === 'unavailable' ? 'Location unknown' : state);

/**
 * Settings → Garage automation. One setup for the whole home, kept in Home Assistant as an
 * automation (see GarageAutomationProvider): it watches everyone chosen, so the door opens and
 * closes for each of them with Haus Marks closed, and every device shows the same choices.
 */
export function GarageSection() {
  const { settings } = useSettings();
  const { status } = useHass();
  const entities = useAllEntities();
  const p = usePalette();
  const { isPhone } = useLayoutMetrics();
  const g = useGarageAutomation();
  const { prefs, save, reload } = g;
  const live = status === 'connected' || status === 'demo';
  const automation = useEntity(g.entityId ?? undefined);
  const thisPhone = settings.phonePresence?.enabled ? settings.phonePresence.entityId : null;

  // another phone may have changed it since this screen was last open
  useEffect(() => reload(), [reload]);

  const covers = Object.values(entities).filter(
    (e) => e.entity_id.startsWith('cover.') && ['garage', 'gate', 'door', undefined].includes(e.attributes.device_class as string | undefined),
  );
  const people = Object.values(entities)
    .filter((e) => isPresenceEntity(e.entity_id, e.attributes))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const togglePerson = (id: string) => save({ people: prefs.people.includes(id) ? prefs.people.filter((x) => x !== id) : [...prefs.people, id] });
  const toggleDoor = (id: string) => save({ doors: prefs.doors.includes(id) ? prefs.doors.filter((d) => d !== id) : [...prefs.doors, id] });
  // the first time it's turned on from a phone that reports its location, start with that phone
  const turnOn = (v: boolean) => save(v && prefs.people.length === 0 && thisPhone ? { enabled: true, people: [thisPhone] } : { enabled: v });

  const many = prefs.people.length > 1;
  const lastRan = automation?.attributes.last_triggered as string | null | undefined;
  const status_: { tone: 'ok' | 'warn' | 'bad'; text: string } = !live
    ? { tone: 'warn', text: 'Connect to Home Assistant to set this up' }
    : g.error
      ? { tone: 'bad', text: g.error }
      : !g.ready
        ? { tone: 'warn', text: 'Reading from Home Assistant…' }
        : prefs.people.length === 0
          ? { tone: 'warn', text: 'Choose whose comings and goings below' }
          : prefs.doors.length === 0
            ? { tone: 'warn', text: 'Choose which garage door to control below' }
            : !prefs.open && !prefs.close
              ? { tone: 'warn', text: 'Turn on opening or closing below' }
              : g.saving
                ? { tone: 'warn', text: 'Saving to Home Assistant…' }
                : automation?.state === 'off'
                  ? { tone: 'warn', text: 'Turned off in Home Assistant. Turn it back on there under Automations.' }
                  : {
                      tone: 'ok',
                      text: `Running in Home Assistant for ${prefs.people.length} ${prefs.people.length === 1 ? 'person' : 'people'}, even with Haus Marks closed${lastRan ? ` · last ran ${relativeTime(lastRan)}` : ''}`,
                    };
  const dot = status_.tone === 'ok' ? colors.green : status_.tone === 'bad' ? colors.red : colors.orange;
  const busy = (live && !g.ready && !g.error) || g.saving;

  return (
    <>
      <Card>
        <Row
          first
          title="Open and close the garage as people come and go"
          hint="One setup for the whole home, saved in Home Assistant, so it works for everyone chosen with Haus Marks closed."
          right={<Toggle value={prefs.enabled} loading={!g.ready && live && !g.error} onChange={turnOn} />}
        />
        {(prefs.enabled || g.error) && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 }} accessibilityLiveRegion="polite">
            {busy ? <Spinner /> : <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot }} />}
            <T v="caption" style={{ flex: 1, color: status_.tone === 'bad' ? colors.red : undefined }}>
              {status_.text}
            </T>
            {status_.tone === 'bad' && <Button label="Try again" icon="refresh" onPress={g.retry} />}
          </View>
        )}
      </Card>

      <Card title="Whose comings and goings?">
        <T v="caption" style={{ marginBottom: 10 }}>
          Choose everyone the garage should open and close for. Each phone needs to tell Home Assistant where it is: turn on “Report this phone&apos;s location” in Haus Marks on that phone, or use the Home Assistant app. Pick a person or their phone, not both.
        </T>
        {people.length === 0 ? (
          <T v="caption">{live ? 'No people or phones found in Home Assistant yet.' : 'Connect to Home Assistant to see people.'}</T>
        ) : (
          <View accessibilityLabel="Whose comings and goings">
            {people.map((e, i) => {
              const selected = prefs.people.includes(e.entity_id);
              const mine = e.entity_id === thisPhone;
              const where = `${placeLabel(e.state)}${mine ? ' · this phone' : ''}`;
              return (
                <View key={e.entity_id}>
                  {i > 0 && <Divider />}
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected, disabled: !g.ready }}
                    accessibilityLabel={`${nameOf(e)}, ${where}`}
                    disabled={!g.ready}
                    onPress={() => togglePerson(e.entity_id)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 8, opacity: g.ready ? 1 : 0.6 }}
                  >
                    <Icon name={e.entity_id.startsWith('person.') ? 'person' : 'phone'} size={20} color={p.icon} />
                    <View style={{ flex: 1 }}>
                      <T v="body">{nameOf(e)}</T>
                      <T v="caption">{where}</T>
                    </View>
                    <View
                      style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: selected ? colors.green : p.textDim, backgroundColor: selected ? colors.green : 'transparent', alignItems: 'center', justifyContent: 'center' }}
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
        {thisPhone && !prefs.people.includes(thisPhone) && g.ready && (
          <View style={{ marginTop: 10 }}>
            <Button label="Add this phone to the garage" icon="plus" onPress={() => save({ people: [...prefs.people, thisPhone] })} />
          </View>
        )}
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
                right={<Toggle value={prefs.doors.includes(c.entity_id)} onChange={() => toggleDoor(c.entity_id)} />}
              />
            ))}
          </>
        )}
      </Card>

      <Card title="Behavior">
        <Row first title={many ? 'Open when someone arrives' : 'Open when they arrive'} hint="Only if it's closed" right={<Toggle value={prefs.open} onChange={(v) => save({ open: v })} />} />
        <Row title={many ? 'Close when someone leaves' : 'Close when they leave'} hint="Only if it's open" right={<Toggle value={prefs.close} onChange={(v) => save({ close: v })} />} />
        {many && prefs.close && (
          <Row
            title="Close the garage"
            stack={isPhone}
            hint={
              prefs.closeWhen === 'everyone'
                ? 'Only once nobody chosen is home, so it stays open while someone is still there'
                : 'Each time one of them drives off, even if others are home'
            }
            right={
              <Segmented<CloseWhen>
                style={isPhone ? undefined : { width: 260 }}
                value={prefs.closeWhen}
                onChange={(v) => save({ closeWhen: v })}
                options={[
                  { value: 'anyone', label: 'Anyone leaves' },
                  { value: 'everyone', label: 'Everyone gone' },
                ]}
              />
            }
          />
        )}
        <Row
          title="Away for at least"
          stack={isPhone}
          hint="Arriving only opens the door after that person has been gone this long, so GPS drift at home can't open it"
          right={
            <Segmented<string>
              style={isPhone ? undefined : { width: 230 }}
              value={String(prefs.minAway)}
              onChange={(v) => save({ minAway: Number(v) })}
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
          {garageActive(prefs) && many ? 'When two people arrive together, the door opens once. ' : ''}“Home” is Home Assistant&apos;s Home zone. Change its size in Home Assistant under Settings → Areas, labels &amp; zones.
        </T>
      </Card>
    </>
  );
}
