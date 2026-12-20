import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { fireAlert } from '@/alerts/engines';
import { playChime } from '@/alerts/chime';
import { ALERT_PRESETS, type AlertRule } from '@/alerts/rules';
import { Button, Chip, IconButton, Segmented, Slider, T, Toggle } from '@/components/controls';
import { useConfirm } from '@/components/Confirm';
import { Icon } from '@/components/Icon';
import { Card, Row } from '@/components/SettingsKit';
import { useOrderedCameras } from '@/ha/cameras';
import { domainOf, nameOf, relativeTime } from '@/ha/format';
import { useAllEntities } from '@/ha/HomeAssistantProvider';
import { useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { useSheets } from '@/sheets/context';
import { EntityPicker, useInputStyle } from '@/sheets/EntityPicker';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

const ALL_DOMAINS = ['binary_sensor', 'sensor', 'event', 'switch', 'input_boolean', 'select', 'input_select', 'lock', 'cover', 'light', 'media_player', 'button', 'input_button', 'vacuum', 'person', 'device_tracker'];
const newId = () => `r${Math.random().toString(36).slice(2, 9)}`;
const hour = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' });

/** Suggest target states for an entity, so nobody has to guess what Home Assistant calls them. */
function stateSuggestions(entityId: string, current?: string, options?: unknown): { value: string; label: string }[] {
  const d = domainOf(entityId);
  if (d === 'event' || d === 'button' || d === 'input_button') return [{ value: '*', label: 'Rings / is pressed' }];
  const base =
    d === 'binary_sensor' || d === 'switch' || d === 'input_boolean' || d === 'light'
      ? ['on', 'off']
      : d === 'lock'
        ? ['unlocked', 'locked', 'jammed']
        : d === 'cover'
          ? ['open', 'closed']
          : d === 'vacuum'
            ? ['docked', 'returning', 'error']
            : d === 'person' || d === 'device_tracker'
              ? ['home', 'not_home']
              : [];
  const opts = Array.isArray(options) ? options.map(String) : [];
  const list = [...new Set([...base, ...opts, ...(current && !['unknown', 'unavailable'].includes(current) ? [current] : [])])];
  return [...list.slice(0, 6).map((v) => ({ value: v, label: v })), { value: '*', label: 'Any change' }];
}

function RuleForm({ initial, onSave, onCancel }: { initial: AlertRule; onSave: (r: AlertRule) => void; onCancel: () => void }) {
  const p = usePalette();
  const inputStyle = useInputStyle();
  const all = useAllEntities();
  const cameras = useOrderedCameras();
  const [r, setR] = useState(initial);
  const set = (patch: Partial<AlertRule>) => setR((prev) => ({ ...prev, ...patch }));
  const preset = ALERT_PRESETS[r.preset];
  const e = r.entityId ? all[r.entityId] : undefined;
  const suggestions = r.entityId ? stateSuggestions(r.entityId, e?.state, e?.attributes.options) : [];
  const valid = !!r.entityId && r.name.trim() !== '' && (r.action !== 'camera' || !!r.cameraId);

  return (
    <View style={{ gap: 12, padding: 14, borderRadius: 18, backgroundColor: p.surfaceSoft, borderWidth: 1, borderColor: p.border }}>
      <T v="caption" style={{ fontSize: 13.5 }}>{preset.hint}</T>
      <TextInput value={r.name} onChangeText={(t) => set({ name: t })} placeholder="Name, e.g. Doorbell" placeholderTextColor={p.placeholder} style={inputStyle} accessibilityLabel="Alert name" />
      <T v="section">Watch</T>
      <EntityPicker
        domains={preset.domains.length ? preset.domains : ALL_DOMAINS}
        value={r.entityId ? [r.entityId] : []}
        onChange={(ids) => {
          const id = ids[0];
          set({ entityId: id, to: domainOf(id) === 'event' ? '*' : r.to });
        }}
        maxHeight={180}
      />
      {r.entityId && (
        <>
          <T v="section">When it becomes</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {suggestions.map((s) => (
              <Chip key={s.value} label={s.label} active={r.to === s.value} onPress={() => set({ to: s.value })} />
            ))}
          </View>
          <TextInput value={r.to === '*' ? '' : r.to} onChangeText={(t) => set({ to: t || '*' })} placeholder="…or type a state (e.g. complete)" placeholderTextColor={p.placeholder} autoCapitalize="none" style={inputStyle} accessibilityLabel="Target state" />
          <TextInput value={r.from ?? ''} onChangeText={(t) => set({ from: t || undefined })} placeholder="Only when coming from (optional, e.g. running)" placeholderTextColor={p.placeholder} autoCapitalize="none" style={inputStyle} accessibilityLabel="Previous state" />
          <T v="caption">
            {domainOf(r.entityId) === 'event'
              ? `${nameOf(e, r.entityId)} last went off ${e?.state && !isNaN(Date.parse(e.state)) ? relativeTime(e.state) : 'never'}.`
              : `Right now ${nameOf(e, r.entityId)} is “${e?.state ?? 'unknown'}”.`}
          </T>
        </>
      )}
      <T v="section">Then</T>
      <Segmented<AlertRule['action']>
        value={r.action}
        onChange={(action) => set({ action })}
        options={[
          { value: 'camera', label: 'Show a camera' },
          { value: 'alert', label: 'Show a message' },
        ]}
      />
      {r.action === 'camera' ? (
        cameras.length === 0 ? (
          <T v="caption">No cameras found.</T>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {cameras.map((id) => (
              <Chip key={id} icon="cam" label={nameOf(all[id], id)} active={r.cameraId === id} onPress={() => set({ cameraId: id })} />
            ))}
          </View>
        )
      ) : (
        <TextInput value={r.message ?? ''} onChangeText={(t) => set({ message: t || undefined })} placeholder="Message (optional), e.g. Time to move the laundry" placeholderTextColor={p.placeholder} style={inputStyle} accessibilityLabel="Message" />
      )}
      <Row first title="Play the chime" right={<Toggle value={r.chime} onChange={(v) => set({ chime: v })} />} />
      <Row
        title="Close automatically"
        stack
        right={
          <Segmented<string>
            value={String(r.autoCloseSec)}
            onChange={(v) => set({ autoCloseSec: Number(v) })}
            options={[
              { value: '0', label: 'Never' },
              { value: '15', label: '15 s' },
              { value: '30', label: '30 s' },
              { value: '60', label: '1 min' },
            ]}
          />
        }
      />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button label="Save" kind="primary" icon="check" disabled={!valid} onPress={() => onSave({ ...r, name: r.name.trim() })} />
        <Button label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}

function describeRule(r: AlertRule, all: ReturnType<typeof useAllEntities>) {
  const who = r.entityId ? nameOf(all[r.entityId], r.entityId) : 'Nothing chosen';
  const when = r.to === '*' ? 'changes' : `becomes ${r.to}${r.from ? ` (from ${r.from})` : ''}`;
  const then = r.action === 'camera' ? `show ${r.cameraId ? nameOf(all[r.cameraId], r.cameraId) : 'a camera'}` : 'show a message';
  return `When ${who} ${when} → ${then}${r.chime ? ' + chime' : ''}`;
}

export function AlertsSection() {
  const { settings, update } = useSettings();
  const { isPhone } = useLayoutMetrics();
  const sheets = useSheets();
  const all = useAllEntities();
  const p = usePalette();
  const [editing, setEditing] = useState<AlertRule | null>(null);
  const confirm = useConfirm();
  const rules = settings.alertRules;
  const save = (r: AlertRule) => {
    update({ alertRules: rules.some((x) => x.id === r.id) ? rules.map((x) => (x.id === r.id ? r : x)) : [...rules, r] });
    setEditing(null);
  };
  const start = (preset: AlertRule['preset']) => {
    const d = ALERT_PRESETS[preset];
    setEditing({ id: newId(), enabled: true, preset, name: d.name, entityId: '', to: d.to, from: d.from, action: d.action, chime: true, autoCloseSec: preset === 'doorbell' ? 60 : 0 });
  };
  const presenceSensors = Object.values(all).filter((e) =>
    (e.entity_id.startsWith('binary_sensor.') && ['motion', 'occupancy', 'presence', undefined].includes(e.attributes.device_class as string | undefined)) || e.entity_id.startsWith('person.'),
  );
  const cameraAvailable = Platform.OS !== 'web';

  return (
    <>
      <Card title="Pop-ups">
        <T v="caption" style={{ fontSize: 13.5, marginBottom: 6 }}>
          Show a camera when the doorbell rings, or a message when the washer finishes. Pop-ups wake the screen and run on this device while Haus Marks is open.
        </T>
        {rules.length === 0 && !editing && <T v="caption" style={{ paddingVertical: 8 }}>No pop-ups yet.</T>}
        {rules.map((r, i) =>
          editing?.id === r.id ? (
            <RuleForm key={r.id} initial={editing} onSave={save} onCancel={() => setEditing(null)} />
          ) : (
            <View key={r.id} style={{ paddingVertical: 10, gap: 8, borderTopWidth: i ? 1 : 0, borderTopColor: p.divider }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Icon name={r.action === 'camera' ? 'cam' : 'bell'} size={20} color={p.iconDim} />
                <Pressable style={{ flex: 1 }} onPress={() => setEditing(r)} accessibilityRole="button" accessibilityLabel={`Edit ${r.name}`} accessibilityHint={describeRule(r, all)}>
                  <T v="body">{r.name}</T>
                  <T v="caption">{describeRule(r, all)}</T>
                </Pressable>
                <Toggle label={`${r.name} enabled`} value={r.enabled} onChange={(v) => update({ alertRules: rules.map((x) => (x.id === r.id ? { ...x, enabled: v } : x)) })} />
              </View>
              <View style={{ flexDirection: 'row', gap: 8, paddingLeft: 30 }}>
                <Button label="Test" icon="zap" onPress={() => fireAlert(r, sheets, settings)} />
                <Button label="Edit" icon="pencil" onPress={() => setEditing(r)} />
                <IconButton
                  icon="trash"
                  size={44}
                  onPress={async () => {
                    if (await confirm({ title: `Delete "${r.name}"?`, confirmLabel: 'Delete pop-up' })) update({ alertRules: rules.filter((x) => x.id !== r.id) });
                  }}
                  accessibilityLabel={`Delete ${r.name}`}
                />
              </View>
            </View>
          ),
        )}
        {editing && !rules.some((x) => x.id === editing.id) && <RuleForm initial={editing} onSave={save} onCancel={() => setEditing(null)} />}
        {!editing && (
          <>
            <T v="section" style={{ marginTop: 12, marginBottom: 8 }}>Add</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button label="Doorbell → camera" icon="bell" onPress={() => start('doorbell')} />
              <Button label="Appliance finished" icon="check" onPress={() => start('appliance')} />
              <Button label="Motion → camera" icon="cam" onPress={() => start('motion')} />
              <Button label="Custom" icon="plus" onPress={() => start('custom')} />
            </View>
          </>
        )}
      </Card>

      <Card title="Walk-up: wake and welcome chime">
        <T v="caption" style={{ fontSize: 13.5 }}>
          {isPhone ? 'Made for a wall tablet running Haus Marks as the hub. ' : ''}
          When someone walks up, the screen wakes by itself — no tap needed. It can also chime, and if there are notifications or today&apos;s events nobody has looked at yet, show what&apos;s waiting.
        </T>
        <Row first title="Wake when someone walks up" hint="Leaves the screensaver as soon as someone is in front of the hub" right={<Toggle value={settings.wakeOnApproach} onChange={(v) => update({ wakeOnApproach: v })} />} />
        <Row title="Chime when someone walks up" right={<Toggle value={settings.presenceChime} onChange={(v) => update({ presenceChime: v })} />} />
        {(settings.presenceChime || settings.wakeOnApproach) && (
          <>
            <Row
              title="Notice people with"
              stack
              right={
                <Segmented<'camera' | 'sensor'>
                  value={cameraAvailable ? settings.presenceSource : 'sensor'}
                  onChange={(v) => update({ presenceSource: v })}
                  options={[
                    ...(cameraAvailable ? [{ value: 'camera' as const, label: "This tablet's camera" }] : []),
                    { value: 'sensor' as const, label: 'A Home Assistant sensor' },
                  ]}
                />
              }
            />
            {settings.presenceSource === 'camera' && cameraAvailable ? (
              <>
                <T v="caption">The front camera checks a tiny, low-resolution frame every 1.5 seconds for movement. Frames stay on this tablet and are deleted right away.</T>
                <Row
                  title="Sensitivity"
                  stack={isPhone}
                  right={
                    <Segmented<'low' | 'medium' | 'high'>
                      style={isPhone ? undefined : { width: 240 }}
                      value={settings.presenceSensitivity}
                      onChange={(v) => update({ presenceSensitivity: v })}
                      options={[
                        { value: 'low', label: 'Low' },
                        { value: 'medium', label: 'Medium' },
                        { value: 'high', label: 'High' },
                      ]}
                    />
                  }
                />
              </>
            ) : (
              <>
                <T v="caption">Pick a motion, occupancy or presence sensor near the hub (or a person).</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  {presenceSensors.length === 0 && <T v="caption">No motion or presence sensors found.</T>}
                  {presenceSensors.map((e) => (
                    <Chip key={e.entity_id} label={nameOf(e)} active={settings.presenceSensor === e.entity_id} onPress={() => update({ presenceSensor: e.entity_id })} />
                  ))}
                </View>
              </>
            )}
            {settings.presenceChime && (
            <>
            <Row
              title="Chime for anyone walking by"
              hint={settings.chimeOnWalkBy ? 'A greeting chime every time, even with nothing waiting' : 'Only chime when something is waiting'}
              right={<Toggle value={settings.chimeOnWalkBy} onChange={(v) => update({ chimeOnWalkBy: v })} />}
            />
            <Row title="Unread notifications" right={<Toggle value={settings.chimeForNotifications} onChange={(v) => update({ chimeForNotifications: v })} />} />
            <Row title="Today's events not viewed yet" hint="Counts as viewed once the Calendar tab is opened today" right={<Toggle value={settings.chimeForEvents} onChange={(v) => update({ chimeForEvents: v })} />} />
            <Row
              title="At most every"
              stack={isPhone}
              right={
                <Segmented<string>
                  style={isPhone ? undefined : { width: 260 }}
                  value={String(settings.chimeCooldownMin)}
                  onChange={(v) => update({ chimeCooldownMin: Number(v) })}
                  options={[
                    { value: '10', label: '10m' },
                    { value: '30', label: '30m' },
                    { value: '60', label: '1h' },
                    { value: '120', label: '2h' },
                  ]}
                />
              }
            />
            </>
            )}
          </>
        )}
      </Card>

      <Card title="Chime sound">
        <Row
          first
          title="Volume"
          right={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Slider value={settings.chimeVolume} onCommit={(v) => update({ chimeVolume: Math.round(v * 100) / 100 })} color={colors.blue} style={{ width: isPhone ? 130 : 200 }} label="Chime volume" />
              <Button label="Play" icon="play" onPress={() => playChime(settings.chimeVolume)} />
            </View>
          }
        />
        <Row title="Quiet hours" hint="No chimes overnight (pop-ups still show)" right={<Toggle value={settings.quietHours} onChange={(v) => update({ quietHours: v })} />} />
        {settings.quietHours && (
          <View style={{ gap: 8, paddingBottom: 6 }}>
            {(['quietStart', 'quietEnd'] as const).map((k) => (
              <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T v="body" style={{ width: 60 }}>{k === 'quietStart' ? 'From' : 'Until'}</T>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: 14, backgroundColor: p.surface, padding: 4 }}>
                  <IconButton icon="chevronLeft" size={44} onPress={() => update({ [k]: (settings[k] + 23) % 24 })} accessibilityLabel={`${k === 'quietStart' ? 'Start' : 'End'} one hour earlier`} />
                  <T v="body" style={{ flex: 1, textAlign: 'center' }} accessibilityLiveRegion="polite">{hour(settings[k])}</T>
                  <IconButton icon="chevronRight" size={44} onPress={() => update({ [k]: (settings[k] + 1) % 24 })} accessibilityLabel={`${k === 'quietStart' ? 'Start' : 'End'} one hour later`} />
                </View>
              </View>
            ))}
          </View>
        )}
      </Card>
    </>
  );
}
