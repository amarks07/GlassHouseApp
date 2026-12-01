import { useMemo } from 'react';
import { TextInput, View } from 'react-native';

import { ALARM_SERVICE, describeAction, type AlarmAction } from '@/automation/schedules';
import { Bubble, T } from '@/components/controls';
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
  const { locks, covers, alarm } = useMemo(() => {
    const all = Object.values(entities);
    return {
      locks: all.filter((e) => domainOf(e.entity_id) === 'lock'),
      covers: all.filter((e) => domainOf(e.entity_id) === 'cover' && ['garage', 'gate', 'door', undefined].includes(e.attributes.device_class as string | undefined)),
      alarm: all.find((e) => domainOf(e.entity_id) === 'alarm_control_panel'),
    };
  }, [entities]);

  const unlocked = locks.filter((l) => l.state !== 'locked');
  const open = covers.filter((c) => c.state !== 'closed');
  const secure = unlocked.length === 0 && open.length === 0;
  const status = secure
    ? `${locks.length ? 'All doors locked' : 'No locks'}${covers.length ? ' · Garage closed' : ''}`
    : [unlocked.length && `${unlocked.length} unlocked`, open.length && `${open.length} open`].filter(Boolean).join(' · ');

  const left = (
    <>
      <Enter index={0}>
      <Glass radius={26} style={{ padding: 20, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Bubble size={58} icon="shield" color={secure ? 'rgba(52,199,89,0.9)' : 'rgba(255,159,10,0.95)'} />
        <View style={{ flex: 1 }}>
          <T v="title">{secure ? 'Home is secure' : 'Needs attention'}</T>
          <T v="caption" style={{ fontSize: 13.5 }}>{status}</T>
        </View>
      </Glass>
      </Enter>
      {alarm && (
        <>
          <SectionTitle>Alarm</SectionTitle>
          <Enter index={1}>
            <ModeButtons<AlarmMode>
              label="Alarm mode"
              value={alarm.state as AlarmMode}
              options={ALARM_MODES}
              onChange={(v) => callService('alarm_control_panel', ALARM_SERVICE[v], { entity_id: alarm.entity_id })}
            />
          </Enter>
          <SectionTitle>Alarm schedule</SectionTitle>
          <Enter index={2}>
            <Glass radius={24} style={{ padding: 16 }}>
              <ScheduleList
                kind="alarm"
                entityId={alarm.entity_id}
                defaults={{ time: '22:30', alarm: { mode: 'armed_night' } }}
                renderAction={(d, set) => (
                  <View style={{ gap: 10 }}>
                    <T v="section">Set the alarm to</T>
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
                  </View>
                )}
              />
            </Glass>
          </Enter>
        </>
      )}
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
      {covers.length > 0 && (
        <>
          <SectionTitle>Garage & gates</SectionTitle>
          <Enter index={2}>
          <Glass style={{ paddingHorizontal: 16 }}>
            {covers.map((c, i) => (
              <View key={c.entity_id}>
                {i > 0 && <Divider />}
                <CoverRow entity={c} />
              </View>
            ))}
          </Glass>
          </Enter>
        </>
      )}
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
