import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { describeAction, describeDays, formatTime, nextRun, parseTime, type Schedule, type ScheduleKind } from '@/automation/schedules';
import { newScheduleId, useSchedules } from '@/automation/useSchedules';
import { Button, IconButton, Segmented, T, Toggle } from '@/components/controls';
import { useConfirm } from '@/components/Confirm';
import { Icon, type IconName } from '@/components/Icon';
import { Presence } from '@/components/Presence';
import { useInputStyle } from '@/sheets/EntityPicker';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Hour / minute steppers with AM-PM — big targets, no tiny wheel. */
export function TimeStepper({ value, onChange }: { value: string; onChange: (t: string) => void }) {
  const p = usePalette();
  const { h, m } = parseTime(value);
  const set = (hh: number, mm: number) => onChange(`${String((hh + 24) % 24).padStart(2, '0')}:${String((mm + 60) % 60).padStart(2, '0')}`);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const pm = h >= 12;
  const box = { alignItems: 'center' as const, gap: 4 };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
      <View style={box}>
        <IconButton icon="chevronUp" size={44} onPress={() => set(h + 1, m)} accessibilityLabel="Later hour" />
        <T style={{ fontSize: 34, fontWeight: '300', minWidth: 52, textAlign: 'center' }} accessibilityLabel={`${h12} o'clock`}>{h12}</T>
        <IconButton icon="chevronDown" size={44} onPress={() => set(h - 1, m)} accessibilityLabel="Earlier hour" />
      </View>
      <T style={{ fontSize: 34, fontWeight: '300', color: p.textDim }}>:</T>
      <View style={box}>
        <IconButton icon="chevronUp" size={44} onPress={() => set(h, Math.floor(m / 5) * 5 + 5 >= 60 ? 0 : Math.floor(m / 5) * 5 + 5)} accessibilityLabel="5 minutes later" />
        <T style={{ fontSize: 34, fontWeight: '300', minWidth: 52, textAlign: 'center' }} accessibilityLabel={`${m} minutes`}>{String(m).padStart(2, '0')}</T>
        <IconButton icon="chevronDown" size={44} onPress={() => set(h, Math.ceil(m / 5) * 5 - 5 < 0 ? 55 : Math.ceil(m / 5) * 5 - 5)} accessibilityLabel="5 minutes earlier" />
      </View>
      <Segmented<'am' | 'pm'>
        style={{ width: 120 }}
        value={pm ? 'pm' : 'am'}
        onChange={(v) => set(v === 'pm' ? (h % 12) + 12 : h % 12, m)}
        options={[
          { value: 'am', label: 'AM' },
          { value: 'pm', label: 'PM' },
        ]}
      />
    </View>
  );
}

export function DayPicker({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  const p = usePalette();
  const all = days.length === 0 || days.length === 7;
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel="Days">
        {DAY_LETTERS.map((l, i) => {
          const on = all || days.includes(i);
          return (
            <Pressable
              key={i}
              onPress={() => {
                const cur = all ? [0, 1, 2, 3, 4, 5, 6] : days;
                const next = on ? cur.filter((d) => d !== i) : [...cur, i].sort();
                onChange(next.length === 7 ? [] : next.length ? next : [i]);
              }}
              accessibilityRole="checkbox"
              accessibilityLabel={DAY_NAMES[i]}
              accessibilityState={{ checked: on }}
              aria-checked={on}
              style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.blueStrong : p.surface }}>
              <T v="label" style={on ? { color: '#fff' } : undefined}>{l}</T>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {[
          { label: 'Every day', d: [] },
          { label: 'Weekdays', d: [1, 2, 3, 4, 5] },
          { label: 'Weekends', d: [0, 6] },
        ].map((q) => (
          <Button key={q.label} label={q.label} scale={0.85} onPress={() => onChange(q.d)} />
        ))}
      </View>
    </View>
  );
}

/**
 * List + editor for schedules of one device. `renderAction` draws the "what happens" part of
 * the editor; `defaults` seeds a new schedule.
 */
export function ScheduleList({
  kind,
  entityId,
  defaults,
  renderAction,
  unit,
  header,
  plans,
}: {
  kind: ScheduleKind;
  entityId: string;
  defaults: Partial<Schedule>;
  renderAction: (draft: Schedule, set: (patch: Partial<Schedule>) => void) => ReactNode;
  unit?: string;
  /** drawn above the list (e.g. a day timeline) */
  header?: (list: Schedule[]) => ReactNode;
  /** one-tap sets of schedules, e.g. a daily temperature plan */
  plans?: { label: string; icon: IconName; make: () => Schedule[] }[];
}) {
  const p = usePalette();
  const sched = useSchedules(kind, entityId);
  const input = useInputStyle();
  const confirm = useConfirm();
  const [draft, setDraft] = useState<Schedule | null>(null);
  const [now] = useState(() => new Date());

  if (draft) {
    const set = (patch: Partial<Schedule>) => setDraft({ ...draft, ...patch });
    const isNew = !sched.list.some((s) => s.id === draft.id);
    return (
      <View style={{ gap: 16 }}>
        <T v="heading">{isNew ? 'New schedule' : 'Edit schedule'}</T>
        <TextInput
          value={draft.name ?? ''}
          onChangeText={(name) => set({ name: name || undefined })}
          placeholder="Label (optional), e.g. Wake up"
          accessibilityLabel="Schedule label"
          style={input}
        />
        <TimeStepper value={draft.time} onChange={(time) => set({ time })} />
        <DayPicker days={draft.days} onChange={(days) => set({ days })} />
        {renderAction(draft, set)}
        {sched.error && (
          <T v="caption" style={{ color: colors.red }} accessibilityLiveRegion="polite">
            {sched.error}
          </T>
        )}
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Button label="Cancel" onPress={() => setDraft(null)} />
          <Button
            label="Save schedule"
            kind="primary"
            icon="check"
            loading={sched.busy}
            onPress={async () => {
              if (await sched.save(draft)) setDraft(null);
            }}
          />
          {!isNew && (
            <Button
              label="Delete"
              kind="danger"
              icon="trash"
              onPress={async () => {
                if (!(await confirm({ title: 'Delete this schedule?', message: `${describeDays(draft.days)} at ${formatTime(draft.time)} — it's removed from Home Assistant too.`, confirmLabel: 'Delete schedule' }))) return;
                if (await sched.remove(draft)) setDraft(null);
              }}
            />
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      {header?.(sched.list)}
      {sched.list.length === 0 && <T v="caption">No schedules yet.</T>}
      <Presence items={sched.list} keyOf={(s) => s.id} itemStyle={{ marginBottom: 8 }}>
        {(s) => {
          const next = nextRun(s, now);
          return (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, backgroundColor: p.surfaceSoft, opacity: s.enabled ? 1 : 0.6 }}>
              <Pressable
                onPress={() => setDraft(s)}
                style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}
                accessibilityRole="button"
                accessibilityLabel={`${s.name ? `${s.name}, ` : ''}${formatTime(s.time)}, ${describeDays(s.days)}, ${describeAction(s, unit)}`}
                accessibilityHint="Edit this schedule">
                <T style={{ fontSize: 24, fontWeight: '300' }}>
                  {formatTime(s.time)}
                  {s.name ? <T v="label">{`  ${s.name}`}</T> : null}
                </T>
                <T v="body" numberOfLines={1}>{describeAction(s, unit)}</T>
                <T v="caption" numberOfLines={1}>
                  {describeDays(s.days)}
                  {next ? ` · next ${next.toLocaleDateString([], { weekday: 'short' })}` : ''}
                </T>
              </Pressable>
              <Toggle label={`${formatTime(s.time)} schedule`} value={s.enabled} onChange={(v) => sched.toggle(s, v)} />
            </View>
          );
        }}
      </Presence>
      {sched.error && <T v="caption" style={{ color: colors.red }}>{sched.error}</T>}
      {plans?.map((pl) => (
        <Button key={pl.label} label={pl.label} icon={pl.icon} kind="primary" loading={sched.busy} onPress={() => sched.saveMany(pl.make())} />
      ))}
      <Button
        label="Add schedule"
        icon="plus"
        onPress={() => setDraft({ id: newScheduleId(), kind, entityId, enabled: true, time: '07:00', days: [], ...defaults } as Schedule)}
      />
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
        <Icon name="clock" size={14} color={p.textDim} />
        <T v="caption" style={{ flex: 1 }}>
          {sched.synced
            ? 'Saved in Home Assistant as automations, so they run with this screen off and everyone using this Home Assistant sees and edits the same schedules. Needs an administrator token.'
            : 'Demo mode: schedules are kept in the app only. Connected to Home Assistant they are saved as automations.'}
        </T>
      </View>
    </View>
  );
}
