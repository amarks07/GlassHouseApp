import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { Button, Chip, IconButton, T, Toggle } from '@/components/controls';
import { useConfirm } from '@/components/Confirm';
import { Icon } from '@/components/Icon';
import { useInputStyle } from '@/sheets/EntityPicker';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { addDays, addMinutes, DAY_MS, endAfter, nextQuarterHour, onDay, parseDateOnly, sameDay, shiftEnd, startOfDay, type CalEvent } from './dates';
import { DayPicker } from './DayPicker';
import { errorText, useCalendarActions, useCalendars } from './useCalendar';

export const fmtTime = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const fmtDay = (d: Date) => d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });

export function relativeDay(d: Date, today = new Date()) {
  if (sameDay(d, today)) return 'Today';
  if (sameDay(d, addDays(today, 1))) return 'Tomorrow';
  if (sameDay(d, addDays(today, -1))) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long' });
}

function Header({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 }}>
      <T v="title" style={{ flex: 1 }}>{title}</T>
      <IconButton icon="x" size={38} onPress={onClose} accessibilityLabel="Close" />
    </View>
  );
}

/** One end of the event: a date that opens a month calendar and, unless it's all day, a ‹ time › stepper. */
function WhenRow({ label, value, allDay, open, after, onToggle, onStep }: { label: 'Starts' | 'Ends'; value: Date; allDay: boolean; open: boolean; /** nothing earlier is allowed than this */ after?: Date; onToggle: () => void; onStep: (minutes: number) => void }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <T v="section" maxFontSizeMultiplier={1.2} style={{ width: 54 }}>{label}</T>
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Pressable
          onPress={onToggle}
          accessibilityRole="button"
          accessibilityLabel={`${label} ${value.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}`}
          accessibilityHint={open ? 'Closes the calendar' : 'Opens a calendar to pick the date'}
          accessibilityState={{ expanded: open }}
          style={({ pressed }) => ({
            flexGrow: 1,
            flexBasis: 104,
            minHeight: 48,
            paddingHorizontal: 8,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 14,
            backgroundColor: open ? p.selected : p.surface,
            opacity: pressed ? 0.7 : 1,
          })}>
          <T v="body" numberOfLines={1} style={{ color: open ? p.onSelected : p.text }}>{fmtDay(value)}</T>
        </Pressable>
        {!allDay && (
          <View style={{ flexGrow: 1, flexBasis: 160, flexDirection: 'row', alignItems: 'center', borderRadius: 14, backgroundColor: p.surface, padding: 2 }}>
            <IconButton icon="chevronLeft" size={44} onPress={after && addMinutes(value, -15) <= after ? undefined : () => onStep(-15)} accessibilityLabel={`${label} 15 minutes earlier`} />
            <T v="body" numberOfLines={1} accessibilityLiveRegion="polite" style={{ flex: 1, textAlign: 'center' }}>{fmtTime(value)}</T>
            <IconButton icon="chevronRight" size={44} onPress={() => onStep(15)} accessibilityLabel={`${label} 15 minutes later`} />
          </View>
        )}
      </View>
    </View>
  );
}

export function NewEventSheet({ date, onClose }: { date?: string; onClose: () => void }) {
  const p = usePalette();
  const inputStyle = useInputStyle();
  const calendars = useCalendars();
  const writable = calendars.filter((c) => c.canCreate);
  const { create } = useCalendarActions();

  const initialDay = date ? parseDateOnly(date) : startOfDay(new Date());
  const initialStart = (() => {
    const next = nextQuarterHour(new Date());
    // future day: default to 9:00; today: the next quarter hour
    return sameDay(initialDay, next) ? next : addMinutes(initialDay, 9 * 60);
  })();

  const [title, setTitle] = useState('');
  const [calendarId, setCalendarId] = useState(writable.find((c) => !c.hidden)?.id ?? writable[0]?.id ?? '');
  const [allDay, setAllDay] = useState(false);
  const [start, setStart] = useState(initialStart);
  // all day: the last day (inclusive); its time is kept for when "All day" is switched off again
  const [end, setEnd] = useState(() => addMinutes(initialStart, 60));
  const [picking, setPicking] = useState<'start' | 'end' | null>(null);
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // moving the start keeps the event's length
  const moveStart = (next: Date) => {
    setEnd(shiftEnd(start, end, next));
    setStart(next);
  };
  const toggleAllDay = (on: boolean) => {
    // an evening event that runs past midnight is still a one-day event
    if (on && end.getTime() - start.getTime() < DAY_MS) setEnd(onDay(end, start));
    if (!on) setEnd(endAfter(start, end));
    setAllDay(on);
  };
  const pickEnd = (day: Date) => {
    const next = onDay(end, day);
    setEnd(allDay ? next : endAfter(start, next));
    setPicking(null);
  };
  const ready = title.trim() !== '' && !!calendarId && !saving;

  const save = async () => {
    if (!ready) return;
    setSaving(true);
    setError(null);
    try {
      await create({
        calendarId,
        summary: title.trim(),
        allDay,
        start: allDay ? startOfDay(start) : start,
        end: allDay ? addDays(startOfDay(end), 1) : end,
        location: location.trim() || undefined,
        description: notes.trim() || undefined,
      });
      onClose();
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  };

  if (writable.length === 0) {
    return (
      <View style={{ gap: 12 }}>
        <Header title="New event" onClose={onClose} />
        <T v="body">No calendars you can add events to</T>
        <T v="caption">
          Add the Google Calendar integration in Home Assistant (Settings → Devices &amp; services → Add integration → Google Calendar) for each person, or create a Local Calendar. Then the calendars show up here.
        </T>
      </View>
    );
  }

  return (
    <View style={{ gap: 14 }}>
      <Header title="New event" onClose={onClose} />
      <TextInput value={title} onChangeText={setTitle} placeholder="Title" placeholderTextColor={p.placeholder} style={[inputStyle, { fontSize: 17 }]} autoFocus returnKeyType="done" />

      <T v="section">Calendar</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {writable.map((c) => (
          <Chip key={c.id} label={c.name} dot={c.color} active={calendarId === c.id} onPress={() => setCalendarId(c.id)} />
        ))}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <T v="body" style={{ flex: 1 }}>All day</T>
        <Toggle label="All day" value={allDay} onChange={toggleAllDay} />
      </View>

      <WhenRow label="Starts" value={start} allDay={allDay} open={picking === 'start'} onToggle={() => setPicking((x) => (x === 'start' ? null : 'start'))} onStep={(m) => moveStart(addMinutes(start, m))} />
      {picking === 'start' && (
        <DayPicker
          label="Start date"
          value={start}
          onPick={(d) => {
            moveStart(onDay(start, d));
            setPicking(null);
          }}
        />
      )}
      <WhenRow
        label="Ends"
        value={end}
        allDay={allDay}
        open={picking === 'end'}
        onToggle={() => setPicking((x) => (x === 'end' ? null : 'end'))}
        after={start}
        onStep={(m) => setEnd(addMinutes(end, m))}
      />
      {picking === 'end' && <DayPicker label="End date" value={end} min={start} onPick={pickEnd} />}

      <TextInput value={location} onChangeText={setLocation} placeholder="Location (optional)" placeholderTextColor={p.placeholder} style={inputStyle} />
      <TextInput
        value={notes}
        onChangeText={setNotes}
        placeholder="Notes (optional)"
        placeholderTextColor={p.placeholder}
        multiline
        style={[inputStyle, { minHeight: 70, paddingTop: 12, textAlignVertical: 'top' }]}
      />
      {error && <T v="caption" style={{ color: colors.red }}>{error}</T>}
      <Button label={saving ? 'Adding…' : 'Add event'} kind="primary" icon="calendarPlus" loading={saving} disabled={!ready} onPress={save} />
    </View>
  );
}

export function EventSheet({ event, onClose }: { event: CalEvent; onClose: () => void }) {
  const p = usePalette();
  const calendars = useCalendars();
  const cal = calendars.find((c) => c.id === event.calendarId);
  const { remove } = useCalendarActions();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lastDay = addDays(event.end, event.allDay ? -1 : 0);
  const when = event.allDay
    ? sameDay(event.start, lastDay)
      ? `${fmtDay(event.start)} · all day`
      : `${fmtDay(event.start)} – ${fmtDay(lastDay)} · all day`
    : sameDay(event.start, event.end)
      ? `${fmtDay(event.start)} · ${fmtTime(event.start)} – ${fmtTime(event.end)}`
      : `${fmtDay(event.start)} ${fmtTime(event.start)} – ${fmtDay(event.end)} ${fmtTime(event.end)}`;

  const del = async () => {
    const ok = await confirm({
      title: event.recurrenceId ? 'Delete this occurrence?' : `Delete "${event.summary || 'this event'}"?`,
      message: event.recurrenceId ? 'Only this one is deleted; the rest of the series stays.' : 'It\'s deleted from the calendar in Home Assistant too.',
      confirmLabel: 'Delete event',
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await remove(event);
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ width: 6, alignSelf: 'stretch', borderRadius: 3, backgroundColor: cal?.color ?? colors.blue }} />
        <View style={{ flex: 1 }}>
          <T v="title">{event.summary}</T>
          <T v="caption" style={{ marginTop: 4, fontSize: 14 }}>{when}</T>
        </View>
        <IconButton icon="x" size={38} onPress={onClose} accessibilityLabel="Close" />
      </View>
      <View style={{ gap: 10, padding: 14, borderRadius: 16, backgroundColor: p.surfaceSoft }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: cal?.color ?? colors.blue }} />
          <T v="body">{cal?.name ?? event.calendarId}</T>
        </View>
        {event.location && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name="pin" size={16} color={p.iconDim} />
            <T v="body" style={{ flex: 1 }}>{event.location}</T>
          </View>
        )}
        {event.description && <T v="caption" style={{ fontSize: 14 }}>{event.description}</T>}
      </View>
      {error && <T v="caption" style={{ color: colors.red }}>{error}</T>}
      {cal?.canDelete && event.uid ? (
        <Button
          label={busy ? 'Deleting…' : 'Delete event'}
          icon="trash"
          loading={busy}
          onPress={del}
        />
      ) : (
        <T v="caption">This calendar is read-only here.</T>
      )}
    </View>
  );
}
