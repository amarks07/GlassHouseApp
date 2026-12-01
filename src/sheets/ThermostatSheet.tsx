import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { ClimateControls } from '@/climate/ClimateControls';
import { useNextClimateChange } from '@/climate/ClimateSchedule';
import { Bubble, Button, IconButton, T } from '@/components/controls';
import { Icon } from '@/components/Icon';
import { nameOf } from '@/ha/format';
import { useEntity, useIsPending } from '@/ha/HomeAssistantProvider';
import { usePalette } from '@/state/theme';
import { climateStatus, hvacColor } from '@/widgets/climate';

/** Opens Settings → Thermostats for one thermostat (schedule + which options it offers). */
export function useOpenClimateSettings() {
  const router = useRouter();
  return (entityId: string, widgetId?: string) =>
    router.navigate(`/settings?section=climate&entity=${encodeURIComponent(entityId)}${widgetId ? `&widget=${encodeURIComponent(widgetId)}` : ''}` as never);
}

/**
 * The thermostat popup: temperature, heat / cool mode, fan and preset. The settings button
 * goes to Settings → Thermostats for the schedule and which options appear.
 */
export function ThermostatSheet({ entityId, widgetId, onClose }: { entityId: string; widgetId?: string; onClose: () => void }) {
  const e = useEntity(entityId);
  const p = usePalette();
  const pending = useIsPending(entityId);
  const next = useNextClimateChange(entityId);
  const openSettings = useOpenClimateSettings();
  const toSettings = () => {
    onClose();
    openSettings(entityId, widgetId);
  };

  return (
    <View style={{ gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Bubble size={48} icon="thermo" color={hvacColor(e?.state ?? 'heat')} loading={pending} />
        <View style={{ flex: 1 }}>
          <T v="title" numberOfLines={1}>{nameOf(e, entityId)}</T>
          <T v="caption" numberOfLines={1}>{climateStatus(e)}</T>
        </View>
        <IconButton icon="settings" size={44} onPress={toSettings} accessibilityLabel="Thermostat settings" accessibilityHint="Schedule and which options this thermostat shows" />
        <IconButton icon="x" size={44} onPress={onClose} accessibilityLabel="Close" />
      </View>
      <ClimateControls entityId={entityId} big />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: p.surfaceSoft }}>
        <Icon name="clock" size={18} color={p.iconDim} />
        <T v="body" style={{ flex: 1 }} numberOfLines={2}>
          {next ? `Next: ${next}` : 'No schedule yet'}
        </T>
        <Button label={next ? 'Schedule' : 'Add a schedule'} scale={0.85} onPress={toSettings} />
      </View>
    </View>
  );
}
