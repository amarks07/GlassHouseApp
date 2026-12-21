import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { ALARM_SERVICE, describeAction, type AlarmAction } from '@/automation/schedules';
import { Bubble, Button, T } from '@/components/controls';
import { CameraAlertsCard } from '@/security/CameraAlertsCard';
import { DetectionAlertsCard } from '@/security/DetectionAlertsCard';
import { NightScheduleCard } from '@/security/NightScheduleCard';
import { useSecurity } from '@/security/useSecurity';
import { ModeButtons, type ModeOption } from '@/components/ModeButtons';
import { ScheduleList } from '@/components/ScheduleList';
import { useInputStyle } from '@/sheets/EntityPicker';
import { colors } from '@/theme';
import { Enter } from '@/components/Enter';
import { Glass } from '@/components/Glass';
import { CoverRow, Divider, LockRow } from '@/components/rows';
import { PageTitle, Screen, SectionTitle } from '@/components/Screen';
import { domainOf } from '@/ha/format';
import { useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';

type AlarmMode = AlarmAction['mode'];
const ALARM_MODES: ModeOption<AlarmMode>[] = [
  { value: 'disarmed', label: 'Off', icon: 'power' },
  { value: 'armed_home', label: 'Home', icon: 'home', color: colors.blueStrong },
  { value: 'armed_away', label: 'Away', icon: 'lock', color: '#c45c00' },
  { value: 'armed_night', label: 'Night', icon: 'moon', color: '#5e4ac9' },
];

export default function SecurityScreen() {
  const entities = useAllEntities();
  const { callService } = useHass();
  const { isPhone } = useLayoutMetrics();
  const input = useInputStyle();
  const sec = useSecurity();
  const { locks, covers } = useMemo(() => {
    const all = Object.values(entities);
    return {
      locks: all.filter((e) => domainOf(e.entity_id) === 'lock'),
      covers: all.filter((e) => domainOf(e.entity_id) === 'cover' && ['garage', 'gate', 'door', undefined].includes(e.attributes.device_class as string | undefined)),
    };
  }, [entities]);

  // the alarm panel, or the Haus Marks helper for homes with cameras but no panel
  const alarm = sec.modeEntity ? entities[sec.modeEntity] : undefined;
  const isHelper = sec.modeEntity.startsWith('input_select.');
  const setMode = (v: AlarmMode) =>
    isHelper
      ? callService('input_select', 'select_option', { entity_id: sec.modeEntity, option: v })
      : callService('alarm_control_panel', ALARM_SERVICE[v], { entity_id: sec.modeEntity });

  const unlocked = locks.filter((l) => l.state !== 'locked');
  const open = covers.filter((c) => c.state !== 'closed');
  const secure = unlocked.length === 0 && open.length === 0;
  // cameras: whether they're recording and alerting right now (when they follow the mode)
  const camerasLine = sec.prefs.camerasFollow && sec.found.length ? (sec.now.on ? 'Cameras recording' : `Cameras not recording (${sec.now.reason})`) : null;
  const status = [
    secure
      ? `${locks.length ? 'All doors locked' : 'No locks'}${covers.length ? ' · Garage closed' : ''}`
      : [unlocked.length && `${unlocked.length} unlocked`, open.length && `${open.length} open`].filter(Boolean).join(' · '),
    camerasLine,
  ]
    .filter(Boolean)
    .join(' · ');

  const left = (
    <>
      <Enter index={0}>
      <Glass radius={26} style={{ padding: 20, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Bubble size={58} icon="shield" color={secure ? undefined : 'rgba(255,159,10,0.95)'} />
        <View style={{ flex: 1 }}>
          <T v="title">{secure ? 'Home is secure' : 'Needs attention'}</T>
          <T v="caption" style={{ fontSize: 13.5 }}>{status}</T>
        </View>
      </Glass>
      </Enter>
      {alarm && (
        <>
          <SectionTitle>{isHelper ? 'Security mode' : 'Alarm'}</SectionTitle>
          <Enter index={1}>
            <ModeButtons<AlarmMode>
              label={isHelper ? 'Security mode' : 'Alarm mode'}
              value={alarm.state as AlarmMode}
              options={ALARM_MODES}
              onChange={setMode}
            />
          </Enter>
          <SectionTitle>{isHelper ? 'Schedule' : 'Alarm schedule'}</SectionTitle>
          <Enter index={2}>
            <Glass radius={24} style={{ padding: 16 }}>
              <ScheduleList
                kind="alarm"
                entityId={alarm.entity_id}
                defaults={{ time: '22:30', alarm: { mode: 'armed_night' } }}
                renderAction={(d, set) => (
                  <View style={{ gap: 10 }}>
                    <T v="section">{isHelper ? 'Set security to' : 'Set the alarm to'}</T>
                    <ModeButtons<AlarmMode>
                      label="Scheduled alarm mode"
                      value={d.alarm?.mode}
                      options={ALARM_MODES}
                      onChange={(mode) => set({ alarm: { ...d.alarm, mode } })}
                    />
                    {alarm.attributes.code_format ? (
                      <TextInput
                        value={d.alarm?.code ?? ''}
                        onChangeText={(code) => set({ alarm: { mode: d.alarm?.mode ?? 'armed_away', code } })}
                        placeholder="Alarm code (needed by your panel)"
                        secureTextEntry
                        keyboardType="number-pad"
                        accessibilityLabel="Alarm code"
                        style={input}
                      />
                    ) : null}
                    <T v="caption">{describeAction(d)}</T>
                    {sec.prefs.presence && d.alarm?.mode === 'armed_away' ? (
                      <T v="caption">Phone locations are on, so this is skipped while anyone is home.</T>
                    ) : null}
                  </View>
                )}
              />
            </Glass>
          </Enter>
          <SectionTitle>Night</SectionTitle>
          <Enter index={2}>
            <NightScheduleCard entityId={alarm.entity_id} needsCode={!!alarm.attributes.code_format} helper={isHelper} />
          </Enter>
        </>
      )}
      {!alarm && (sec.found.length > 0 || sec.lockIds.length > 0 || sec.candidates.length > 0) && (
        <>
          <SectionTitle>Security mode</SectionTitle>
          <Enter index={1}>
            <Glass radius={24} style={{ padding: 16, gap: 12 }}>
              <T v="body">
                {sec.busy
                  ? 'Adding a security mode to Home Assistant (Off, Home, Away, Night) so camera recording and door locks can follow it and be scheduled…'
                  : 'No alarm panel found. Haus Marks adds a security mode to Home Assistant (Off, Home, Away, Night) so your cameras, locks, schedules and phone locations have something to follow.'}
              </T>
              {sec.error ? <T v="caption" style={{ color: colors.red }}>{`Couldn't add it: ${sec.error}. Home Assistant needs an administrator token for this.`}</T> : null}
              {sec.live ? (
                <Button label={sec.error ? 'Try again' : 'Add security mode'} icon="shield" kind="primary" loading={sec.busy} onPress={sec.createHelper} />
              ) : (
                <T v="caption">Connect to Home Assistant to add it.</T>
              )}
            </Glass>
          </Enter>
        </>
      )}
      <SectionTitle>When armed</SectionTitle>
      <Enter index={3}>
        <CameraAlertsCard sec={sec} />
      </Enter>
      <SectionTitle>Detection alerts</SectionTitle>
      <Enter index={4}>
        <DetectionAlertsCard sec={sec} />
      </Enter>
    </>
  );

  const right = (
    <>
      {locks.length > 0 && (
        <>
          <SectionTitle>Locks</SectionTitle>
          <Enter index={1}>
          <Glass style={{ paddingHorizontal: 16 }}>
            {locks.map((l, i) => (
              <View key={l.entity_id}>
                {i > 0 && <Divider />}
                <LockRow entity={l} />
              </View>
            ))}
          </Glass>
          </Enter>
        </>
      )}
      <SectionTitle>Garage & gates</SectionTitle>
      <Enter index={2}>
      <Glass style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
        {covers.map((c, i) => (
          <View key={c.entity_id}>
            {i > 0 && <Divider />}
            <CoverRow entity={c} />
          </View>
        ))}
        {covers.length === 0 && (
          <T v="caption" style={{ paddingTop: 14 }}>No garage doors or gates yet. If yours runs on a relay, add it from the relay and its sensor.</T>
        )}
        <Button
          label="Add a door from relays"
          icon="plus"
          accessibilityHint="Opens Settings, Doors and gates"
          style={{ marginTop: 12, alignSelf: 'flex-start' }}
          onPress={() => router.navigate('/settings?section=doors' as never)}
        />
      </Glass>
      </Enter>
    </>
  );

  return (
    <Screen>
      <PageTitle title="Security" />
      {isPhone ? (
        <>
          {left}
          {right}
        </>
      ) : (
        <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>{left}</View>
          <View style={{ flex: 1.2, marginTop: -24 }}>{right}</View>
        </View>
      )}
    </Screen>
  );
}
