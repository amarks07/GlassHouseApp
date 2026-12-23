import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { AutomationsButton, DeviceAutomations, useNextPowerChange } from '@/automation/DeviceAutomations';
import { canSchedulePower } from '@/automation/schedules';
import { Bubble, Button, IconButton, T } from '@/components/controls';
import { Icon, type IconName } from '@/components/Icon';
import { domainOf, nameOf, relativeTime } from '@/ha/format';
import { useEntity, useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { buttonCommand } from '@/widgets/groupActions';
import { lockLabel } from '@/widgets/LockButton';
import { GarageDoor } from '@/widgets/SecurityTiles';

export function deviceIcon(entityId: string, deviceClass?: unknown, state?: string): IconName {
  const d = domainOf(entityId);
  if (d === 'lock') return state === 'locked' ? 'lock' : 'unlock';
  if (d === 'cover') return 'garage';
  if (d === 'scene') return 'film';
  if (d === 'script' || d === 'automation') return 'flow';
  if (d === 'button' || d === 'input_button') return 'zap';
  if (d === 'media_player') return 'tv';
  if (d === 'vacuum') return 'robot';
  if (d === 'sensor' || d === 'binary_sensor') return 'grid';
  if (d === 'fan') return 'fan';
  if (deviceClass === 'outlet' || /plug|outlet|socket/i.test(entityId)) return 'plug';
  return 'power';
}

/** Things that are simply on or off. */
const ON_OFF = ['switch', 'input_boolean', 'fan', 'light', 'automation', 'humidifier'];

const RUN: Record<string, { label: string; service: string; past: string }> = {
  scene: { label: 'Run scene', service: 'turn_on', past: 'Last run' },
  script: { label: 'Run script', service: 'turn_on', past: 'Last run' },
  button: { label: 'Press', service: 'press', past: 'Last pressed' },
  input_button: { label: 'Press', service: 'press', past: 'Last pressed' },
};

const COVER_STOP = 8;

function RoundButton({ icon, label, name, color, iconColor, busy, onPress, checked }: { icon: IconName; label: string; name: string; color?: string; iconColor?: string; busy?: boolean; onPress: () => void; checked?: boolean }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy && checked === undefined}
      accessibilityRole={checked === undefined ? 'button' : 'switch'}
      accessibilityLabel={name}
      accessibilityState={{ checked, busy }}
      aria-checked={checked}
      style={({ pressed }) => ({
        alignSelf: 'center',
        width: 148,
        height: 148,
        borderRadius: 74,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: color ?? p.surfaceStrong,
        opacity: pressed ? 0.8 : 1,
      })}>
      <Icon name={icon} size={46} color={iconColor ?? p.icon} />
      <T v="label" style={{ color: iconColor ?? p.text }}>{label}</T>
    </Pressable>
  );
}

/** When something last happened, or '' if it never has. */
function ago(iso: unknown) {
  return typeof iso === 'string' && !Number.isNaN(Date.parse(iso)) ? relativeTime(iso) : '';
}

/**
 * The details of any device that has no bigger view of its own: its controls (on / off, lock /
 * unlock, open / stop / close, run), its state and when it last changed. Things that can be
 * scheduled also show the next change and the automations button.
 */
export function DeviceSheet({ entityId, title, onClose }: { entityId: string; title?: string; onClose: () => void }) {
  const e = useEntity(entityId);
  const p = usePalette();
  const { callService } = useHass();
  const pending = useIsPending(entityId);
  const [showAutomations, setShowAutomations] = useState(false);
  const { next } = useNextPowerChange(entityId);
  const name = title ?? nameOf(e, entityId);
  const domain = domainOf(entityId);
  const unavailable = !e || e.state === 'unavailable';
  const on = e?.state === 'on';
  const icon = deviceIcon(entityId, e?.attributes.device_class, e?.state);
  const schedulable = canSchedulePower(entityId);
  const locked = e?.state === 'locked';
  const run = RUN[domain];
  const unit = (e?.attributes.unit_of_measurement as string | undefined) ?? '';
  const battery = e?.attributes.battery_level as number | undefined;
  // a door on its way can still be sent back or stopped from here, so only the state says it's moving
  const doorState = { open: 'Open', closed: 'Closed', opening: 'Opening…', closing: 'Closing…', unknown: 'Position unknown' }[e?.state ?? ''] ?? e?.state;
  const status = unavailable
    ? 'Unavailable'
    : domain === 'lock'
      ? lockLabel(e.state, pending)
      : domain === 'cover'
        ? doorState
        : run
          ? { scene: 'Scene', script: on ? 'Running' : 'Script' }[domain] ?? 'Button'
          : ON_OFF.includes(domain) || domain === 'binary_sensor'
            ? on ? 'On' : e.state === 'off' ? 'Off' : e.state
            : `${e.state}${unit ? ` ${unit}` : ''}`;
  // scenes and buttons keep the time they last ran as their state
  const last = run ? ago(domain === 'script' ? e?.attributes.last_triggered : e?.state) : ago(e?.last_changed);
  const facts = [
    { label: run?.past ?? 'Last changed', value: last || (run ? 'Not yet' : '') },
    { label: 'Battery', value: battery !== undefined ? `${battery}%` : '' },
  ].filter((f) => f.value);
  const cover = (service: string) => callService('cover', service, { entity_id: entityId });
  const canStop = (((e?.attributes.supported_features as number | undefined) ?? 0) & COVER_STOP) !== 0;
  const set = (v: boolean) => callService(domain, v ? 'turn_on' : 'turn_off', { entity_id: entityId });

  let controls: ReactNode;
  if (ON_OFF.includes(domain)) {
    controls = <RoundButton icon="power" label={on ? 'On' : 'Off'} name={name} checked={on} busy={pending} color={on ? colors.warm : undefined} iconColor={on ? colors.warmIcon : undefined} onPress={() => set(!on)} />;
  } else if (domain === 'lock') {
    const busy = pending || e?.state === 'locking' || e?.state === 'unlocking';
    controls = (
      <RoundButton
        icon={locked ? 'lock' : 'unlock'}
        label={busy ? 'Working…' : locked ? 'Unlock' : 'Lock'}
        name={`${locked ? 'Unlock' : 'Lock'} ${name}`}
        busy={busy}
        color={locked ? undefined : e?.state === 'jammed' ? '#d70015' : '#c45c00'}
        iconColor={locked ? undefined : '#fff'}
        onPress={() => callService('lock', locked ? 'unlock' : 'lock', { entity_id: entityId })}
      />
    );
  } else if (domain === 'cover') {
    const open = e?.state === 'open' || e?.state === 'opening';
    controls = (
      <View style={{ alignItems: 'center', gap: 20 }}>
        {e?.attributes.device_class !== 'blind' && (
          <GarageDoor open={open} moving={e?.state === 'opening' || e?.state === 'closing'} width={150} tone={{ frame: p.textFaint, slat: p.scheme === 'light' ? 'rgba(28,28,30,0.2)' : 'rgba(255,255,255,0.4)' }} />
        )}
        <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
          <Button label="Open" style={{ flex: 1 }} disabled={e?.state === 'open' || e?.state === 'opening'} onPress={() => cover('open_cover')} accessibilityLabel={`Open ${name}`} />
          {canStop && <Button label="Stop" style={{ flex: 1 }} onPress={() => cover('stop_cover')} accessibilityLabel={`Stop ${name}`} />}
          <Button label="Close" style={{ flex: 1 }} disabled={e?.state === 'closed' || e?.state === 'closing'} onPress={() => cover('close_cover')} accessibilityLabel={`Close ${name}`} />
        </View>
      </View>
    );
  } else if (run) {
    controls = <Button label={run.label} icon={icon} loading={pending} onPress={() => callService(domain, run.service, { entity_id: entityId })} />;
  } else if (domain === 'media_player' || domain === 'vacuum') {
    const cmd = buttonCommand({ action: 'entity', entityId }, e?.state);
    const label = domain === 'media_player' ? (e?.state === 'playing' ? 'Pause' : 'Play') : e?.state === 'cleaning' ? 'Return to dock' : 'Start cleaning';
    controls = <Button label={label} icon={icon} loading={pending} onPress={() => cmd && callService(cmd.domain, cmd.service, cmd.data)} />;
  }

  if (showAutomations) return <DeviceAutomations scheduleKey={entityId} device={name} onBack={() => setShowAutomations(false)} />;

  return (
    <View style={{ gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Bubble size={44} icon={icon} color={on ? colors.warm : undefined} iconColor={on ? colors.warmIcon : undefined} loading={pending} />
        <View style={{ flex: 1 }}>
          <T v="title" numberOfLines={2}>{name}</T>
          <T v="caption" numberOfLines={1} accessibilityLiveRegion="polite">{status}</T>
        </View>
        {schedulable && <AutomationsButton scheduleKey={entityId} device={name} onPress={() => setShowAutomations(true)} />}
        <IconButton icon="x" size={44} onPress={onClose} accessibilityLabel="Close" />
      </View>
      {unavailable ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 16, backgroundColor: p.surfaceSoft }} accessibilityLiveRegion="polite">
          <Icon name="wifiOff" size={18} color={p.iconDim} />
          <T v="body" style={{ flex: 1 }}>
            {`${name} isn't responding.${schedulable ? ' Its schedules still run in Home Assistant once it\'s back.' : ''}`}
          </T>
        </View>
      ) : (
        controls
      )}
      {facts.length > 0 && (
        <View style={{ gap: 8, padding: 12, borderRadius: 16, backgroundColor: p.surfaceSoft }}>
          {facts.map((f) => (
            <View key={f.label} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }} accessible>
              <T v="body">{f.label}</T>
              <T v="caption" style={{ fontSize: 14 }}>{f.value}</T>
            </View>
          ))}
        </View>
      )}
      {schedulable && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: p.surfaceSoft }}>
        <Icon name="schedule" size={18} color={p.iconDim} />
        <T v="body" style={{ flex: 1 }} numberOfLines={2}>
          {next ? `Next: ${next}` : 'No schedule yet'}
        </T>
        <Button label={next ? 'Automations' : 'Add a schedule'} scale={0.85} onPress={() => setShowAutomations(true)} />
      </View>}
    </View>
  );
}
