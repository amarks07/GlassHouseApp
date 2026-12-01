import { useMemo } from 'react';
import { View } from 'react-native';

import { Bubble, Segmented, T } from '@/components/controls';
import { Enter } from '@/components/Enter';
import { Glass } from '@/components/Glass';
import { CoverRow, Divider, LockRow } from '@/components/rows';
import { PageTitle, Screen, SectionTitle } from '@/components/Screen';
import { domainOf } from '@/ha/format';
import { useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';

const ALARM_MODES = [
  { value: 'disarmed', label: 'Off', service: 'alarm_disarm' },
  { value: 'armed_home', label: 'Home', service: 'alarm_arm_home' },
  { value: 'armed_away', label: 'Away', service: 'alarm_arm_away' },
  { value: 'armed_night', label: 'Night', service: 'alarm_arm_night' },
];

export default function SecurityScreen() {
  const entities = useAllEntities();
  const { callService } = useHass();
  const { isPhone } = useLayoutMetrics();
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
          <Segmented
            value={alarm.state}
            onChange={(v) => {
              const m = ALARM_MODES.find((x) => x.value === v);
              if (m) callService('alarm_control_panel', m.service, { entity_id: alarm.entity_id });
            }}
            options={ALARM_MODES.map((m) => ({ value: m.value, label: m.label }))}
          />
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
