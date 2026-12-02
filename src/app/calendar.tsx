import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';

import { markCalendarSeen } from '@/alerts/seen';
import { addDays, dayKey, eventsByDay, monthGrid, sameDay, startOfDay, type CalEvent } from '@/calendar/dates';
import { fmtTime, relativeDay } from '@/calendar/CalendarSheets';
import { useCalendarEvents, useCalendars, type CalendarInfo } from '@/calendar/useCalendar';
import { Button, Chip, IconButton, Spinner, T } from '@/components/controls';
import { Enter } from '@/components/Enter';
import { Presence } from '@/components/Presence';
import { Glass } from '@/components/Glass';
import { Icon } from '@/components/Icon';
import { PageTitle, Screen } from '@/components/Screen';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSheets } from '@/sheets/context';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

const AGENDA_DAYS = 14;

function MonthCard({
  month,
  selected,
  today,
  byDay,
  colorOf,
  weekStart,
  loading,
  onSelect,
  onMonth,
  compact,
}: {
  month: Date;
  selected: Date;
  today: Date;
  byDay: Map<string, CalEvent[]>;
  colorOf: (id: string) => string;
  weekStart: 0 | 1;
  loading: boolean;
  onSelect: (d: Date) => void;
  onMonth: (delta: number) => void;
  compact: boolean;
}) {
  const p = usePalette();
  const grid = monthGrid(month.getFullYear(), month.getMonth(), weekStart);
  const names = Array.from({ length: 7 }, (_, i) => grid[i].toLocaleDateString([], { weekday: 'narrow' }));
  const cell = compact ? 44 : 52;

  return (
    <Glass radius={28} style={{ padding: compact ? 14 : 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <T v="title" style={{ flex: 1 }}>{month.toLocaleDateString([], { month: 'long', year: 'numeric' })}</T>
        {loading && <Spinner />}
        <IconButton icon="chevronLeft" size={40} onPress={() => onMonth(-1)} accessibilityLabel="Previous month" />
        <IconButton icon="chevronRight" size={40} onPress={() => onMonth(1)} accessibilityLabel="Next month" />
      </View>
      <View style={{ flexDirection: 'row' }}>
        {names.map((n, i) => (
          <T key={i} v="section" style={{ flex: 1, textAlign: 'center', marginBottom: 6 }}>{n}</T>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {grid.map((d) => {
          const inMonth = d.getMonth() === month.getMonth();
          const isSel = sameDay(d, selected);
          const isToday = sameDay(d, today);
          const evs = byDay.get(dayKey(d)) ?? [];
          const dots = [...new Set(evs.map((e) => e.calendarId))].slice(0, 4);
          return (
            <Pressable
              key={dayKey(d)}
              onPress={() => onSelect(d)}
              accessibilityLabel={`${d.toDateString()}, ${evs.length} events`}
              style={{ width: `${100 / 7}%`, height: cell, alignItems: 'center', justifyContent: 'center' }}>
              <View
                style={{
                  width: compact ? 36 : 40,
                  height: compact ? 36 : 40,
                  borderRadius: 20,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: isSel ? p.selected : 'transparent',
                  borderWidth: isToday && !isSel ? 2 : 0,
                  borderColor: p.scheme === 'dark' ? '#7cc4ff' : colors.blue,
                }}>
                <T v="body" style={{ color: isSel ? p.onSelected : isToday ? (p.scheme === 'dark' ? '#7cc4ff' : colors.blue) : p.text, opacity: inMonth || isSel ? 1 : 0.35, fontWeight: isToday || isSel ? '700' : '500' }}>
                  {d.getDate()}
                </T>
              </View>
              <View style={{ flexDirection: 'row', gap: 3, height: 6, marginTop: 1 }}>
                {dots.map((id) => (
                  <View key={id} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colorOf(id), opacity: inMonth ? 1 : 0.5 }} />
                ))}
              </View>
            </Pressable>
          );
        })}
      </View>
    </Glass>
  );
}

const eventKey = (e: CalEvent) => `${e.calendarId}-${e.uid ?? e.summary}-${e.start.getTime()}`;

function EventRow({ e, cal, onPress }: { e: CalEvent; cal?: CalendarInfo; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingVertical: 10, opacity: pressed ? 0.6 : 1 })} accessibilityLabel={e.summary}>
      <View style={{ width: 64 }}>
        <T v="label">{e.allDay ? 'All day' : fmtTime(e.start)}</T>
        {!e.allDay && <T v="caption">{fmtTime(e.end)}</T>}
      </View>
      <View style={{ width: 4, borderRadius: 2, backgroundColor: cal?.color ?? colors.blue }} />
      <View style={{ flex: 1 }}>
        <T v="body" numberOfLines={1}>{e.summary}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
          <T v="caption" numberOfLines={1} style={{ flexShrink: 1 }}>{cal?.name ?? e.calendarId}</T>
          {e.location && (
            <>
              <Icon name="pin" size={12} color={p.iconDim} />
              <T v="caption" numberOfLines={1} style={{ flexShrink: 1 }}>{e.location}</T>
            </>
          )}
        </View>
      </View>
    </Pressable>
  );
}

function Agenda({ from, byDay, calById, onOpen, onAdd }: { from: Date; byDay: Map<string, CalEvent[]>; calById: Map<string, CalendarInfo>; onOpen: (e: CalEvent) => void; onAdd: (d: Date) => void }) {
  const p = usePalette();
  const today = startOfDay(new Date());
  // always show the selected day; after that, only days with something on them
  const shownDays = useMemo(
    () =>
      Array.from({ length: AGENDA_DAYS }, (_, i) => addDays(from, i))
        .map((d, i) => ({ d, i, evs: byDay.get(dayKey(d)) ?? [] }))
        .filter((x) => x.i === 0 || x.evs.length > 0),
    [from, byDay],
  );
  return (
    <View>
      {/* days and events animate out when a calendar filter hides them, and in when it shows them */}
      <Presence items={shownDays} keyOf={(x) => dayKey(x.d)} itemStyle={{ paddingBottom: 12 }}>
        {({ d, i, evs }) => (
          <Enter index={i + 1}>
            <Glass radius={24} style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: evs.length ? 2 : 0 }}>
                <T v="heading" style={{ flex: 1, color: sameDay(d, today) ? (p.scheme === 'dark' ? '#7cc4ff' : colors.blue) : p.text }}>
                  {relativeDay(d, today)} <T v="caption" style={{ fontSize: 14 }}>{d.toLocaleDateString([], { month: 'short', day: 'numeric' })}</T>
                </T>
                <IconButton icon="plus" size={34} onPress={() => onAdd(d)} accessibilityLabel={`Add event on ${d.toDateString()}`} />
              </View>
              {evs.length === 0 && <T v="caption" style={{ paddingVertical: 6 }}>Nothing scheduled</T>}
              <Presence items={evs} keyOf={eventKey} appearOnMount stagger={55} delay={140 + i * 40}>
                {(e, j) => (
                  <View style={{ borderTopWidth: j > 0 ? 1 : 0, borderTopColor: p.divider }}>
                    <EventRow e={e} cal={calById.get(e.calendarId)} onPress={() => onOpen(e)} />
                  </View>
                )}
              </Presence>
            </Glass>
          </Enter>
        )}
      </Presence>
    </View>
  );
}

export default function CalendarScreen() {
  const { isPhone, bp } = useLayoutMetrics();
  const { settings, update } = useSettings();
  const sheets = useSheets();
  const calendars = useCalendars();
  const [today] = useState(() => startOfDay(new Date()));
  const [selected, setSelected] = useState(today);
  // opening the calendar counts as having seen today's events (for the welcome chime)
  useEffect(() => markCalendarSeen(), []);
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const visible = calendars.filter((c) => !c.hidden);
  const ids = visible.map((c) => c.id);
  const grid = monthGrid(month.getFullYear(), month.getMonth(), settings.calendarWeekStart);
  const rangeStart = grid[0] < selected ? grid[0] : selected;
  const gridEnd = addDays(grid[41], 1);
  const agendaEnd = addDays(selected, AGENDA_DAYS);
  const rangeEnd = gridEnd > agendaEnd ? gridEnd : agendaEnd;
  const { events, loading, errors } = useCalendarEvents(ids, rangeStart, rangeEnd);

  const byDay = useMemo(() => eventsByDay(events), [events]);
  const calById = useMemo(() => new Map(calendars.map((c) => [c.id, c])), [calendars]);
  const colorOf = (id: string) => calById.get(id)?.color ?? colors.blue;

  const toggleCal = (c: CalendarInfo) =>
    update({ calendarPrefs: { ...settings.calendarPrefs, [c.id]: { ...settings.calendarPrefs[c.id], hidden: !c.hidden } } });
  const select = (d: Date) => {
    setSelected(d);
    if (d.getMonth() !== month.getMonth() || d.getFullYear() !== month.getFullYear()) setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
  };
  const goToday = () => select(today);
  const openNew = (d?: Date) => sheets.open({ kind: 'newEvent', date: dayKey(d ?? selected) });

  const chips = calendars.length > 1 && (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {calendars.map((c, ci) => (
        <Chip key={c.id} index={ci + 1} label={c.name} dot={c.hidden ? undefined : c.color} active={!c.hidden} onPress={() => toggleCal(c)} />
      ))}
    </ScrollView>
  );

  const header = (
    <PageTitle
      title="Calendar"
      subtitle={calendars.length ? `${visible.length} of ${calendars.length} calendars` : undefined}
      right={
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {!sameDay(selected, today) && <Button label="Today" onPress={goToday} />}
          {isPhone ? (
            <IconButton icon="plus" onPress={() => openNew()} accessibilityLabel="New event" tint={colors.blue} color="#fff" />
          ) : (
            <Button label="Event" icon="plus" kind="primary" onPress={() => openNew()} />
          )}
        </View>
      }
    />
  );

  if (calendars.length === 0) {
    return (
      <Screen>
        {header}
        <Glass radius={26} style={{ padding: 22, gap: 8 }}>
          <Icon name="calendar" size={30} />
          <T v="heading">No calendars in Home Assistant yet</T>
          <T v="caption" style={{ fontSize: 14 }}>
            For each person, add the Google Calendar integration in Home Assistant: Settings → Devices &amp; services → Add integration → Google Calendar, then sign in with their Google account. Their calendars appear here automatically. A Local Calendar works too.
          </T>
        </Glass>
      </Screen>
    );
  }

  const month$ = (
    <Enter index={0}>
    <MonthCard
      month={month}
      selected={selected}
      today={today}
      byDay={byDay}
      colorOf={colorOf}
      weekStart={settings.calendarWeekStart}
      loading={loading}
      onSelect={select}
      onMonth={(d) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + d, 1))}
      compact={isPhone}
    />
    </Enter>
  );
  const errorBox = errors.length > 0 && (
    <Glass radius={18} style={{ padding: 12 }}>
      <T v="caption" style={{ color: colors.red }}>Some calendars didn&apos;t load: {errors.join(' · ')}</T>
    </Glass>
  );
  const agenda = (
    <Agenda from={selected} byDay={byDay} calById={calById} onOpen={(e) => sheets.open({ kind: 'event', event: e })} onAdd={openNew} />
  );

  if (bp === 'wall') {
    return (
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={{ width: 460 }}>
          <Screen>
            {header}
            {month$}
            <View style={{ height: 14 }} />
            {chips}
            {errorBox}
          </Screen>
        </View>
        <View style={{ flex: 1 }}>
          <Screen>
            <View style={{ height: 64 }} />
            {agenda}
          </Screen>
        </View>
      </View>
    );
  }

  return (
    <Screen>
      {header}
      {month$}
      <View style={{ height: 12 }} />
      {chips}
      <View style={{ height: 12 }} />
      {errorBox}
      {agenda}
    </Screen>
  );
}
