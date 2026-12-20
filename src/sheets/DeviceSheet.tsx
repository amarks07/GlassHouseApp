import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AutomationsButton, DeviceAutomations, useNextPowerChange } from '@/automation/DeviceAutomations';
import { Bubble, Button, IconButton, T } from '@/components/controls';
import { Icon, type IconName } from '@/components/Icon';
import { domainOf, nameOf } from '@/ha/format';
import { useEntity, useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

export function deviceIcon(entityId: string, deviceClass?: unknown): IconName {
  const d = domainOf(entityId);
  if (d === 'fan') return 'fan';
  if (deviceClass === 'outlet' || /plug|outlet|socket/i.test(entityId)) return 'plug';
  return 'power';
}

/**
 * The menu for a switch, smart plug or fan: a big on / off button, the next scheduled
 * change, and the automations button for its on / off schedules.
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
  const icon = deviceIcon(entityId, e?.attributes.device_class);
  const set = (v: boolean) => callService(domain, v ? 'turn_on' : 'turn_off', { entity_id: entityId });

  if (showAutomations) return <DeviceAutomations scheduleKey={entityId} device={name} onBack={() => setShowAutomations(false)} />;

  return (
    <View style={{ gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Bubble size={44} icon={icon} color={on ? colors.warm : undefined} iconColor={on ? colors.warmIcon : undefined} loading={pending} />
        <View style={{ flex: 1 }}>
          <T v="title" numberOfLines={2}>{name}</T>
          <T v="caption" numberOfLines={1}>{unavailable ? 'Unavailable' : on ? 'On' : 'Off'}</T>
        </View>
        <AutomationsButton scheduleKey={entityId} device={name} onPress={() => setShowAutomations(true)} />
        <IconButton icon="x" size={44} onPress={onClose} accessibilityLabel="Close" />
      </View>
      {unavailable ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 16, backgroundColor: p.surfaceSoft }} accessibilityLiveRegion="polite">
          <Icon name="wifiOff" size={18} color={p.iconDim} />
          <T v="body" style={{ flex: 1 }}>
            {`${name} isn't responding. Its schedules still run in Home Assistant once it's back.`}
          </T>
        </View>
      ) : (
        <Pressable
          onPress={() => set(!on)}
          accessibilityRole="switch"
          accessibilityLabel={name}
          accessibilityState={{ checked: on, busy: pending }}
          aria-checked={on}
          style={({ pressed }) => ({
            alignSelf: 'center',
            width: 148,
            height: 148,
            borderRadius: 74,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            backgroundColor: on ? colors.warm : p.surfaceStrong,
            opacity: pressed ? 0.8 : 1,
          })}>
          <Icon name="power" size={46} color={on ? colors.warmIcon : p.icon} />
          <T v="label" style={{ color: on ? colors.warmIcon : p.text }}>{on ? 'On' : 'Off'}</T>
        </Pressable>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: p.surfaceSoft }}>
        <Icon name="schedule" size={18} color={p.iconDim} />
        <T v="body" style={{ flex: 1 }} numberOfLines={2}>
          {next ? `Next: ${next}` : 'No schedule yet'}
        </T>
        <Button label={next ? 'Automations' : 'Add a schedule'} scale={0.85} onPress={() => setShowAutomations(true)} />
      </View>
    </View>
  );
}
