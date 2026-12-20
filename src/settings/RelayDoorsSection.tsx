import type { HassEntity } from 'home-assistant-js-websocket';
import { useState } from 'react';
import { View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { useConfirm } from '@/components/Confirm';
import { Bubble, Button, Chip, LoadingBlock, Segmented, T } from '@/components/controls';
import { Card, Row } from '@/components/SettingsKit';
import { domainOf, nameOf, relativeTime } from '@/ha/format';
import { useAllEntities } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import {
  blankConfig,
  defaultClosedState,
  defaultOpenState,
  doorState,
  HOLD_DOMAINS,
  isBlind,
  KINDS,
  MODES,
  partsOf,
  problems,
  PULSE_CHOICES,
  RELAY_DOMAINS,
  SENSOR_DOMAINS,
  type DoorState,
  type RelayDoorConfig,
  type RelayMode,
} from '@/relays/relayDoor';
import { useRelayDoors, type RelayDoor } from '@/relays/useRelayDoors';
import { EntityPicker, useInputStyle } from '@/sheets/EntityPicker';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

const STATE_LABEL: Record<DoorState, string> = { open: 'Open', closed: 'Closed', opening: 'Opening…', closing: 'Closing…', unknown: 'Unknown' };
const BAD = ['unavailable', 'unknown'];
const PULSED = ['switch', 'light', 'input_boolean'];

/**
 * Settings → Doors & gates: build a garage door, gate or door from the relays that drive it and
 * the sensors that say where it is. Each one is saved to Home Assistant as a cover helper.
 */
export function RelayDoorsSection() {
  const { doors, error, loading, available, save, remove, refresh } = useRelayDoors();
  const all = useAllEntities();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<{ door?: RelayDoor; config: RelayDoorConfig } | null>(null);

  if (!available) {
    return (
      <Card>
        <T v="body">Not connected to Home Assistant</T>
        <T v="caption" style={{ marginTop: 6 }}>Doors are saved in Home Assistant, so connect first (Settings → Home Assistant).</T>
      </Card>
    );
  }

  if (editing) {
    return (
      <DoorEditor
        key={editing.door?.entryId ?? 'new'}
        door={editing.door}
        initial={editing.config}
        onCancel={() => setEditing(null)}
        onSave={async (c) => {
          await save(c, editing.door);
          setEditing(null);
        }}
        onDelete={
          editing.door
            ? async () => {
                const d = editing.door!;
                const ok = await confirm({
                  title: `Delete "${d.config.name}"?`,
                  message: 'This removes the door from Home Assistant, including from dashboards and automations that use it. The relays and sensors stay.',
                  confirmLabel: 'Delete door',
                });
                if (!ok) return;
                await remove(d);
                setEditing(null);
              }
            : undefined
        }
      />
    );
  }

  return (
    <>
      <Card>
        <T v="caption">
          Control a garage door, gate or door that’s wired to a Z-Wave or Zigbee relay. Pick the relay that moves it and the sensor that says where it is,
          and it becomes one garage door you can open and close anywhere in the app, in Home Assistant and with your voice assistant.
        </T>
        <Button
          label="Add a door"
          icon="plus"
          kind="primary"
          style={{ marginTop: 14, alignSelf: 'flex-start' }}
          onPress={() => setEditing({ config: blankConfig() })}
        />
      </Card>
      <Card title="Your doors">
        {loading ? (
          <LoadingBlock label="Loading doors from Home Assistant…" style={{ minHeight: 120 }} />
        ) : error ? (
          <>
            <T v="caption" style={{ color: colors.red }}>{error}</T>
            <Button label="Try again" icon="refresh" onPress={refresh} style={{ marginTop: 12, alignSelf: 'flex-start' }} />
          </>
        ) : !doors?.length ? (
          <T v="caption">None yet. Doors you add here show up on the Security tab and can go on any dashboard as a Garage / cover widget.</T>
        ) : (
          doors.map((d, i) => {
            const cover = d.entityId ? all[d.entityId] : undefined;
            const offline = partsOf(d.config).filter((p) => !all[p.id] || BAD.includes(all[p.id].state));
            return (
              <Row
                key={d.entryId}
                first={i === 0}
                title={d.config.name}
                hint={[
                  cover ? STATE_LABEL[(cover.state as DoorState) in STATE_LABEL ? (cover.state as DoorState) : 'unknown'] : 'Starting…',
                  MODES.find((m) => m.value === d.config.mode)?.label,
                  offline.length ? `${offline.map((p) => p.role.toLowerCase()).join(', ')} offline` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                right={<Button label="Edit" icon="pencil" accessibilityLabel={`Edit ${d.config.name}`} onPress={() => setEditing({ door: d, config: d.config })} />}
              />
            );
          })
        )}
      </Card>
    </>
  );
}

function DoorEditor({
  door,
  initial,
  onSave,
  onCancel,
  onDelete,
}: {
  door?: RelayDoor;
  initial: RelayDoorConfig;
  onSave: (c: RelayDoorConfig) => Promise<void>;
  onCancel: () => void;
  onDelete?: () => Promise<void>;
}) {
  const all = useAllEntities();
  const p = usePalette();
  const inputStyle = useInputStyle();
  const { isPhone } = useLayoutMetrics();
  const [c, setC] = useState(initial);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<RelayDoorConfig>) => setC((prev) => ({ ...prev, ...patch }));
  const issues = problems(c);
  const live = doorState(c, (id) => all[id]);
  const relayDomain = c.relay ? domainOf(c.relay) : '';
  const showPulse = c.mode !== 'hold' && [c.relay, c.closeRelay, c.stopRelay].some((r) => r && PULSED.includes(domainOf(r)));

  const run = async (kind: 'save' | 'delete', fn: () => Promise<void>) => {
    setFailure(null);
    setBusy(kind);
    try {
      await fn();
    } catch (e) {
      setFailure(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const pickSensor = (id: string) => set({ sensor: id, closedState: id ? defaultClosedState(id, all[id]?.state) : 'off', ...(id ? {} : { openSensor: undefined }) });

  return (
    <>
      <Card title={door ? `Edit ${initial.name}` : 'New door'} index={0}>
        <T v="section" style={{ marginBottom: 6 }}>Name</T>
        <TextInput
          value={c.name}
          onChangeText={(name) => set({ name })}
          placeholder="Shop garage"
          placeholderTextColor={p.placeholder}
          accessibilityLabel="Name"
          style={inputStyle}
        />
        <T v="section" style={{ marginTop: 16, marginBottom: 8 }}>What is it?</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityLabel="What is it?">
          {KINDS.map((k, i) => (
            <Chip key={k.value || 'other'} index={i} label={k.label} active={c.kind === k.value} onPress={() => set({ kind: k.value })} />
          ))}
        </View>
        {door && c.kind !== initial.kind && (
          <T v="caption" style={{ marginTop: 6 }}>Home Assistant keeps the type it was made with. To change it, delete the door and add it again.</T>
        )}
      </Card>

      <Card title="How it’s controlled">
        <Segmented<RelayMode>
          options={MODES.map((m) => ({ value: m.value, label: m.label }))}
          value={c.mode}
          onChange={(mode) => set({ mode })}
        />
        <T v="caption" style={{ marginTop: 8 }}>{MODES.find((m) => m.value === c.mode)?.hint}</T>
        <PartPicker
          label={c.mode === 'pair' ? 'Relay that opens it' : 'Relay'}
          hint={c.mode === 'hold' ? 'A switch, light or toggle that stays on' : 'A switch, button or script'}
          domains={c.mode === 'hold' ? HOLD_DOMAINS : RELAY_DOMAINS}
          value={c.relay}
          onChange={(relay) => set({ relay })}
        />
        {c.mode === 'pair' && (
          <>
            <PartPicker label="Relay that closes it" domains={RELAY_DOMAINS} value={c.closeRelay ?? ''} onChange={(closeRelay) => set({ closeRelay })} />
            <PartPicker
              label="Relay that stops it"
              hint="Optional"
              optional
              domains={RELAY_DOMAINS}
              value={c.stopRelay ?? ''}
              onChange={(stopRelay) => set({ stopRelay: stopRelay || undefined })}
            />
          </>
        )}
        {showPulse && (
          <Row
            title="Press length"
            hint={relayDomain === 'button' ? undefined : 'How long the relay stays on for each press. Half a second suits most openers.'}
            stack={isPhone}
            right={
              <Segmented<string>
                style={isPhone ? undefined : { width: 260 }}
                value={String(c.pulseMs)}
                onChange={(v) => set({ pulseMs: Number(v) })}
                options={PULSE_CHOICES.map((ms) => ({ value: String(ms), label: `${ms / 1000}s` }))}
              />
            }
          />
        )}
      </Card>

      <Card title="Where it is">
        <T v="caption">A contact or tilt sensor on the door tells the app whether it’s open or closed.</T>
        <PartPicker label="Closed sensor" hint="Optional, but recommended" optional domains={SENSOR_DOMAINS} value={c.sensor} onChange={pickSensor} />
        {c.sensor ? (
          <>
            <ReadingPicker
              label="Closed when it reads"
              entity={all[c.sensor]}
              value={c.closedState}
              onChange={(closedState) => set({ closedState })}
            />
            <PartPicker
              label="Fully-open sensor"
              hint="Optional. A second sensor at the top shows Opening and Closing while it moves."
              optional
              domains={SENSOR_DOMAINS}
              value={c.openSensor ?? ''}
              onChange={(id) => set({ openSensor: id || undefined, openState: id ? defaultOpenState(id) : undefined })}
            />
            {c.openSensor && (
              <ReadingPicker label="Fully open when it reads" entity={all[c.openSensor]} value={c.openState ?? ''} onChange={(openState) => set({ openState })} />
            )}
          </>
        ) : null}
        {isBlind(c) && c.relay ? (
          <T v="caption" style={{ marginTop: 10, color: colors.orange }}>
            Without a sensor the app can’t tell where the door is. It shows what it was last told to do, and every press moves the door.
          </T>
        ) : null}
        {c.sensor && c.mode === 'pulse' ? (
          <T v="caption" style={{ marginTop: 10 }}>
            For safety, Open only presses the relay when the sensor says closed, and Close only when it says open, so a press never sends the door the wrong way.
          </T>
        ) : null}
        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 }}
          accessibilityLiveRegion="polite"
          accessible
          accessibilityLabel={`Right now: ${isBlind(c) ? 'unknown, no sensor' : STATE_LABEL[live]}`}>
          <Bubble size={40} icon="garage" color={live === 'open' || live === 'opening' ? colors.orange : undefined} />
          <View style={{ flex: 1 }}>
            <T v="body">Right now: {isBlind(c) ? 'No sensor' : STATE_LABEL[live]}</T>
            <T v="caption">Open or close the door by hand to check this follows it.</T>
          </View>
        </View>
      </Card>

      <Card title="Save">
        {tried && issues.length > 0 && (
          <View style={{ gap: 4, marginBottom: 12 }} accessibilityLiveRegion="polite">
            {issues.map((x) => (
              <T key={x} v="caption" style={{ color: colors.red }}>{x}</T>
            ))}
          </View>
        )}
        {failure && <T v="caption" style={{ color: colors.red, marginBottom: 12 }} accessibilityLiveRegion="polite">{failure}</T>}
        <T v="caption" style={{ marginBottom: 12 }}>Saved to Home Assistant as a cover helper. This needs an administrator token.</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Button
            label={door ? 'Save changes' : 'Add door'}
            kind="primary"
            icon="check"
            loading={busy === 'save'}
            disabled={busy !== null}
            onPress={() => {
              setTried(true);
              if (issues.length) return;
              run('save', () => onSave(c));
            }}
          />
          <Button label="Cancel" onPress={onCancel} disabled={busy !== null} />
          {onDelete && <Button label="Delete door" kind="danger" icon="trash" loading={busy === 'delete'} disabled={busy !== null} onPress={() => run('delete', onDelete)} />}
        </View>
      </Card>
    </>
  );
}

/** A labeled entity choice: shows what's picked (with its live state), opens a search list to change it. */
function PartPicker({
  label,
  hint,
  domains,
  value,
  onChange,
  optional,
}: {
  label: string;
  hint?: string;
  domains: string[];
  value: string;
  onChange: (id: string) => void;
  optional?: boolean;
}) {
  const all = useAllEntities();
  const [open, setOpen] = useState(false);
  const e = value ? all[value] : undefined;
  const state = e ? (BAD.includes(e.state) ? 'Offline' : `${e.state} · ${relativeTime(e.last_changed)}`) : value ? 'Not found' : hint ?? 'Not chosen';
  return (
    <View style={{ marginTop: 14 }}>
      <Row
        first
        title={label}
        hint={value ? `${e ? nameOf(e) : value} · ${state}` : state}
        right={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {optional && value ? <Button label="None" accessibilityLabel={`Clear ${label}`} onPress={() => onChange('')} /> : null}
            <Button label={open ? 'Done' : value ? 'Change' : 'Choose'} accessibilityLabel={`${open ? 'Done choosing' : 'Choose'} ${label}`} onPress={() => setOpen(!open)} />
          </View>
        }
      />
      {open && (
        <EntityPicker
          domains={domains}
          value={value ? [value] : []}
          onChange={(ids) => {
            onChange(ids[0] ?? '');
            setOpen(false);
          }}
          maxHeight={280}
        />
      )}
    </View>
  );
}

/** Which reading means closed (or fully open): on/off for contact sensors, anything for text sensors. */
function ReadingPicker({ label, entity, value, onChange }: { label: string; entity: HassEntity | undefined; value: string; onChange: (v: string) => void }) {
  const p = usePalette();
  const inputStyle = useInputStyle();
  const d = entity ? domainOf(entity.entity_id) : '';
  const now = entity && !BAD.includes(entity.state) ? entity.state : null;
  const fixed = d === 'lock' ? ['locked', 'unlocked'] : d === 'sensor' ? null : ['off', 'on'];
  const pretty = (s: string) => (s === 'off' ? 'Off' : s === 'on' ? 'On' : s[0]?.toUpperCase() + s.slice(1));
  return (
    <View style={{ marginTop: 12, gap: 8 }}>
      <T v="section">{label}</T>
      {fixed ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityLabel={label}>
          {fixed.map((s, i) => (
            <Chip key={s} index={i} label={pretty(s)} active={value === s} onPress={() => onChange(s)} />
          ))}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput
            value={value}
            onChangeText={onChange}
            placeholder="closed"
            placeholderTextColor={p.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel={label}
            style={[inputStyle, { flex: 1 }]}
          />
          {now && now !== value ? <Button label={`Use “${now}”`} onPress={() => onChange(now)} /> : null}
        </View>
      )}
      <T v="caption">{now === null ? 'The sensor is offline right now.' : `It reads ${pretty(now)} right now.`}</T>
    </View>
  );
}
