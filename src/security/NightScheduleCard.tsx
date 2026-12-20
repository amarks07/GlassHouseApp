import { useState } from 'react';
import { View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { DEFAULT_NIGHT, formatTime, describeDays, nightPlanFrom, nightSchedules, type NightPlan } from '@/automation/schedules';
import { useSchedules } from '@/automation/useSchedules';
import { Button, Segmented, T, Toggle } from '@/components/controls';
import { Glass } from '@/components/Glass';
import { DayPicker, TimeStepper } from '@/components/ScheduleList';
import { Row } from '@/components/SettingsKit';
import { useInputStyle } from '@/sheets/EntityPicker';
import { colors } from '@/theme';

/**
 * Security tab: the Night schedule — arm Night at bedtime, back to Home (or Off) at
 * wake-up, on the nights you pick. Saved to Home Assistant as two automations.
 */
export function NightScheduleCard({ entityId, needsCode, helper }: { entityId: string; needsCode: boolean; helper: boolean }) {
  const sched = useSchedules('alarm', entityId);
  const input = useInputStyle();
  const saved = nightPlanFrom(sched.night);
  const [draft, setDraft] = useState<NightPlan | null>(null);
  const plan = draft ?? saved;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (patch: Partial<NightPlan>) => setDraft({ ...plan, ...patch });
  const noun = helper ? 'security' : 'the alarm';

  const save = async (next: NightPlan) => {
    if (await sched.saveMany(nightSchedules(entityId, next))) setDraft(null);
  };

  const firstTime = sched.night.length === 0;
  return (
    <Glass radius={24} style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
      <Row
        first
        title="Night schedule"
        hint={
          plan.enabled && !firstTime
            ? `${describeDays(plan.days)}: Night at ${formatTime(plan.start)}, ${plan.morning === 'disarmed' ? 'off' : 'Home'} at ${formatTime(plan.end)}.`
            : `Sets ${noun} to Night at bedtime and back in the morning.`
        }
        right={<Toggle value={plan.enabled} loading={sched.busy} onChange={(v) => (firstTime && !draft ? setDraft({ ...DEFAULT_NIGHT, enabled: v }) : save({ ...plan, enabled: v }))} />}
      />
      {(plan.enabled || dirty) && (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 24, paddingVertical: 12 }}>
            <View style={{ gap: 6 }}>
              <T v="section">Bedtime</T>
              <TimeStepper value={plan.start} onChange={(start) => set({ start })} />
            </View>
            <View style={{ gap: 6 }}>
              <T v="section">Wake-up</T>
              <TimeStepper value={plan.end} onChange={(end) => set({ end })} />
            </View>
          </View>
          <Row stack title="Nights" right={<DayPicker days={plan.days} onChange={(days) => set({ days })} />} />
          <Row
            stack
            title="In the morning"
            right={
              <Segmented<NightPlan['morning']>
                value={plan.morning}
                onChange={(morning) => set({ morning })}
                options={[
                  { value: 'armed_home', label: 'Home' },
                  { value: 'disarmed', label: 'Off' },
                ]}
              />
            }
          />
          {needsCode ? (
            <TextInput
              value={plan.code ?? ''}
              onChangeText={(code) => set({ code })}
              placeholder="Alarm code (needed by your panel)"
              secureTextEntry
              keyboardType="number-pad"
              accessibilityLabel="Alarm code"
              style={[input, { marginBottom: 10 }]}
            />
          ) : null}
          <T v="caption" style={{ paddingVertical: 8, lineHeight: 18 }}>
            {`If ${noun} is set to Away at bedtime it stays Away. In the morning it only switches back if it's still Night, so a change you made overnight is kept.`}
          </T>
          {dirty && (
            <View style={{ flexDirection: 'row', gap: 10, paddingBottom: 12 }}>
              <Button label={firstTime ? 'Save Night schedule' : 'Save changes'} kind="primary" icon="check" loading={sched.busy} onPress={() => save({ ...plan, enabled: true })} />
              <Button label="Cancel" onPress={() => setDraft(null)} />
            </View>
          )}
        </>
      )}
      {sched.error ? <T v="caption" style={{ color: colors.red, paddingBottom: 10 }}>{`Couldn't save to Home Assistant: ${sched.error}`}</T> : null}
    </Glass>
  );
}
