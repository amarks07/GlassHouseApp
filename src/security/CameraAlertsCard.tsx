import { View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { Bubble, Chip, Segmented, T, Toggle } from '@/components/controls';
import { Glass } from '@/components/Glass';
import { Row } from '@/components/SettingsKit';
import { PhonePresenceRows } from '@/presence/PhonePresenceRows';
import { useAllEntities } from '@/ha/HomeAssistantProvider';
import { useInputStyle } from '@/sheets/EntityPicker';
import { colors } from '@/theme';
import { DEFAULT_CLOSE_MODES, type SecurityMode, type SwitchKind } from './automation';
import type { useSecurity } from './useSecurity';

const MODE_CHIPS: { value: SecurityMode; label: string }[] = [
  { value: 'armed_home', label: 'Home' },
  { value: 'armed_away', label: 'Away' },
  { value: 'armed_night', label: 'Night' },
];
const KIND_LABEL: Record<SwitchKind, string> = { record: 'Recording', push: 'Push alerts' };

/**
 * Security tab: Reolink recording + push notifications follow the security mode, and (with
 * phone locations on) go quiet while anyone is home. Everything here is saved to Home
 * Assistant as automations by useSecurity.
 */
export function CameraAlertsCard({ sec }: { sec: ReturnType<typeof useSecurity> }) {
  const { prefs, apply, found, lockIds, doorIds, people, candidates, name, now, live, busy, error, alarm, modeEntity } = sec;
  const entities = useAllEntities();
  const input = useInputStyle();
  const modeNoun = alarm ? 'alarm' : 'security mode';
  const closeModes = prefs.closeModes ?? DEFAULT_CLOSE_MODES;

  // a camera's switches, grouped: { camera: "switch.front_door", record?, push? }
  const cameras = [...new Set(found.map((f) => f.camera))].map((camera) => ({
    camera,
    label: name(found.find((f) => f.camera === camera)!.entityId).replace(/\s+(record|push notifications|push)$/i, ''),
    switches: found.filter((f) => f.camera === camera),
  }));
  const selected = new Set(prefs.switches ?? found.map((f) => f.entityId));
  const toggleSwitch = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    apply({ switches: found.map((f) => f.entityId).filter((x) => next.has(x)) });
  };
  const toggleMode = (m: SecurityMode) =>
    apply({ alertModes: prefs.alertModes.includes(m) ? prefs.alertModes.filter((x) => x !== m) : [...prefs.alertModes, m] });
  const peopleSet = new Set(people.map((p) => p.id));
  const togglePerson = (id: string) => {
    const next = peopleSet.has(id) ? people.map((p) => p.id).filter((x) => x !== id) : [...people.map((p) => p.id), id];
    apply({ people: next });
  };
  const active = prefs.camerasFollow && found.length > 0;

  return (
    <Glass radius={24} style={{ padding: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingBottom: 6 }} accessibilityLiveRegion="polite">
        <Bubble size={46} icon="cctv" color={active && now.on ? colors.blueStrong : undefined} />
        <View style={{ flex: 1 }}>
          <T v="heading">{!active ? 'Camera alerts' : now.on ? 'Recording & alerts on' : 'Recording & alerts off'}</T>
          <T v="caption">{!active ? 'Cameras record and alert on their own schedule' : `${now.reason} · live view keeps working`}</T>
        </View>
      </View>

      {found.length === 0 ? (
        <T v="caption" style={{ paddingVertical: 10 }}>
          No Reolink recording or push switches found. Add your cameras with Home Assistant&apos;s Reolink integration and they&apos;ll show up here.
        </T>
      ) : (
        <>
          <Row
            first
            title={`Follow the ${modeNoun}`}
            hint={`Recording and push notifications turn on when the ${modeNoun} is armed and off when it's off. Cameras keep streaming.`}
            right={<Toggle value={prefs.camerasFollow} onChange={(v) => apply({ camerasFollow: v })} loading={busy} />}
          />
          {prefs.camerasFollow && (
            <>
              <Row
                stack
                title="On in these modes"
                hint="Off always turns them off."
                right={
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {MODE_CHIPS.map((m, i) => (
                      <Chip key={m.value} index={i} label={m.label} active={prefs.alertModes.includes(m.value)} onPress={() => toggleMode(m.value)} />
                    ))}
                  </View>
                }
              />
              <Row
                stack
                title="Cameras"
                hint="What each camera turns on and off."
                right={
                  <View style={{ gap: 10 }}>
                    {cameras.map((c) => (
                      <View key={c.camera} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <T v="body" style={{ flex: 1, minWidth: 110 }}>{c.label}</T>
                        {c.switches.map((s, i) => (
                          <Chip
                            key={s.entityId}
                            index={i}
                            icon={s.kind === 'record' ? 'cam' : 'bell'}
                            label={KIND_LABEL[s.kind]}
                            active={selected.has(s.entityId)}
                            onPress={() => toggleSwitch(s.entityId)}
                          />
                        ))}
                      </View>
                    ))}
                  </View>
                }
              />
            </>
          )}
        </>
      )}

      {lockIds.length > 0 && (
        <>
          <Row
            title="Lock the doors when armed"
            hint={`When the ${modeNoun} switches to ${prefs.alertModes.filter((m) => m !== 'disarmed').map((m) => MODE_CHIPS.find((c) => c.value === m)?.label).filter(Boolean).join(' or ') || 'an armed mode'}, these doors lock.`}
            right={<Toggle value={prefs.lockOnArm} onChange={(v) => apply({ lockOnArm: v })} loading={busy} />}
          />
          {prefs.lockOnArm && (
            <Row
              stack
              title="Doors"
              right={
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {lockIds.map((id, i) => {
                    const chosen = prefs.locks === null || prefs.locks.includes(id);
                    return (
                      <Chip
                        key={id}
                        index={i}
                        icon="lock"
                        label={name(id)}
                        active={chosen}
                        onPress={() => {
                          const cur = prefs.locks ?? lockIds;
                          apply({ locks: chosen ? cur.filter((x) => x !== id) : [...cur, id] });
                        }}
                      />
                    );
                  })}
                </View>
              }
            />
          )}
        </>
      )}

      {doorIds.length > 0 && (
        <>
          <Row
            first={found.length === 0 && lockIds.length === 0}
            title="Close the garage when armed"
            hint={`When the ${modeNoun} switches to ${closeModes.map((m) => MODE_CHIPS.find((c) => c.value === m)?.label).filter(Boolean).join(' or ') || 'a mode below'}, any of these that are open close. Ones already closed are left alone.`}
            right={<Toggle value={!!prefs.closeOnArm} onChange={(v) => apply({ closeOnArm: v })} loading={busy} />}
          />
          {prefs.closeOnArm && (
            <>
              <Row
                stack
                title="When it switches to"
                right={
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {MODE_CHIPS.map((m, i) => {
                      const on = closeModes.includes(m.value);
                      return (
                        <Chip
                          key={m.value}
                          index={i}
                          label={m.label}
                          active={on}
                          onPress={() => apply({ closeModes: on ? closeModes.filter((x) => x !== m.value) : [...closeModes, m.value] })}
                        />
                      );
                    })}
                  </View>
                }
              />
              <Row
                stack
                title="Garage doors and gates"
                right={
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {doorIds.map((id, i) => {
                      const chosen = prefs.closeDoors == null || prefs.closeDoors.includes(id);
                      return (
                        <Chip
                          key={id}
                          index={i}
                          icon="garage"
                          label={name(id)}
                          active={chosen}
                          onPress={() => {
                            const cur = prefs.closeDoors ?? doorIds;
                            apply({ closeDoors: chosen ? cur.filter((x) => x !== id) : [...cur, id] });
                          }}
                        />
                      );
                    })}
                  </View>
                }
              />
            </>
          )}
        </>
      )}

      <Row
        first={found.length === 0 && lockIds.length === 0 && doorIds.length === 0}
        title="Use phone locations"
        hint={
          candidates.length
            ? 'From Haus Marks on your phones (or the Home Assistant app). While anyone is home, recording and push alerts stay off, except in Home and Night.'
            : "Turn on “Report this phone's location” below on each phone first."
        }
        right={<Toggle value={prefs.presence} onChange={(v) => apply({ presence: v })} loading={busy} />}
      />
      <PhonePresenceRows />
      {prefs.presence && candidates.length > 0 && (
        <>
          <Row
            stack
            title="Whose phones count"
            right={
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {candidates.map((id, i) => {
                  const home = entities[id]?.state === 'home';
                  return (
                    <Chip key={id} index={i} icon={home ? 'home' : 'pin'} label={`${name(id)} · ${home ? 'home' : 'away'}`} active={peopleSet.has(id)} onPress={() => togglePerson(id)} />
                  );
                })}
              </View>
            }
          />
          {modeEntity ? (
            <>
              <Row
                stack
                title="When someone gets home"
                right={
                  <Segmented<SecurityMode | 'keep'>
                    value={prefs.onArrive}
                    onChange={(onArrive) => apply({ onArrive })}
                    options={[
                      { value: 'disarmed', label: 'Turn off' },
                      { value: 'armed_home', label: 'Arm Home' },
                      { value: 'keep', label: "Don't change" },
                    ]}
                  />
                }
              />
              <Row
                stack
                title="When everyone has left"
                right={
                  <Segmented<SecurityMode | 'keep'>
                    value={prefs.onLeave}
                    onChange={(onLeave) => apply({ onLeave })}
                    options={[
                      { value: 'armed_away', label: 'Arm Away' },
                      { value: 'keep', label: "Don't change" },
                    ]}
                  />
                }
              />
              <Row
                stack
                title="Wait before arming"
                hint="Everyone has to be gone this long, so a GPS blip doesn't arm the house."
                right={
                  <Segmented<string>
                    value={String(prefs.leaveDelay)}
                    onChange={(v) => apply({ leaveDelay: Number(v) })}
                    options={['0', '5', '10', '15'].map((v) => ({ value: v, label: v === '0' ? 'Now' : `${v} min` }))}
                  />
                }
              />
              {alarm && entities[alarm]?.attributes.code_format ? (
                <TextInput
                  value={prefs.code ?? ''}
                  onChangeText={(code) => apply({ code: code || undefined })}
                  placeholder="Alarm code (needed by your panel)"
                  secureTextEntry
                  keyboardType="number-pad"
                  accessibilityLabel="Alarm code for arming by location"
                  style={[input, { marginTop: 8 }]}
                />
              ) : null}
            </>
          ) : null}
        </>
      )}

      {error ? (
        <T v="caption" style={{ color: colors.red, marginTop: 8 }} accessibilityLiveRegion="polite">
          Couldn&apos;t save to Home Assistant: {error}
        </T>
      ) : (prefs.camerasFollow || prefs.presence || prefs.lockOnArm) ? (
        <T v="caption" style={{ marginTop: 8 }}>
          {live ? 'Saved to Home Assistant as automations, so it keeps working with Haus Marks closed. Phone locations come from the Home Assistant app on each phone, which reports in the background.' : 'Demo mode: kept in the app only.'}
        </T>
      ) : null}
    </Glass>
  );
}
