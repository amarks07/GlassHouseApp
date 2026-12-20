import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';

import { AutomationsButton, DeviceAutomations } from '@/automation/DeviceAutomations';
import { groupKey } from '@/automation/schedules';
import { ColorWheel } from '@/components/ColorWheel';
import { LightFaders } from '@/components/LightFaders';
import { Bubble, Chip, IconButton, Segmented, Slider, T, Toggle } from '@/components/controls';
import {
  brightnessPct,
  isOn,
  kelvinToHex,
  lightColor,
  lightSummary,
  nameOf,
  supportsBrightness,
  supportsColor,
  supportsTemp,
} from '@/ha/format';
import { useEntities, useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { LIGHT_PRESETS } from '@/widgets/lightPresets';

/**
 * Full light controls for a room or a single bulb.
 * The scope chips pick what the big controls affect: "All lights" or one light.
 * Every light also gets its own vertical fader + toggle, laid out side by side.
 */
export function LightSheet({
  entityIds,
  groupId,
  title,
  selected,
  isPhone,
  width,
  onClose,
}: {
  entityIds: string[];
  groupId?: string;
  title?: string;
  selected?: string;
  isPhone: boolean;
  width: number;
  onClose: () => void;
}) {
  const single = entityIds.length === 1 && !groupId;
  const [scope, setScope] = useState<string>(single ? entityIds[0] : (selected ?? 'all'));
  const lights = useEntities(entityIds);
  const [group] = useEntities(groupId ? [groupId] : []);
  const { callService } = useHass();
  const p = usePalette();
  const pendingAny = useIsPending(target0(entityIds, groupId));
  const [showAutomations, setShowAutomations] = useState(false);

  const scoped = scope === 'all' ? undefined : lights[entityIds.indexOf(scope)];
  const reference = scoped ?? group ?? lights.find(isOn) ?? lights[0];
  const target = scope === 'all' ? (groupId ? [groupId] : entityIds) : [scope];
  const anyOn = scope === 'all' ? lights.some(isOn) || isOn(group) : isOn(scoped);

  const avgPct = useMemo(() => {
    if (scoped) return brightnessPct(scoped);
    if (group) return brightnessPct(group);
    const on = lights.filter(isOn);
    return on.length ? Math.round(on.reduce((s, l) => s + brightnessPct(l), 0) / on.length) : 0;
  }, [scoped, group, lights]);

  const canColor = (scoped ? [scoped] : lights).some(supportsColor);
  const canTemp = (scoped ? [scoped] : lights).some(supportsTemp);
  const canDim = (scoped ? [scoped] : lights).some(supportsBrightness);
  const [mode, setMode] = useState<'color' | 'white'>(reference?.attributes.color_mode === 'hs' && canColor ? 'color' : canTemp ? 'white' : 'color');
  /** switching scope also switches Color/White to whatever that light is currently using */
  const selectScope = (next: string) => {
    setScope(next);
    const ref = next === 'all' ? (group ?? lights.find(isOn) ?? lights[0]) : lights[entityIds.indexOf(next)];
    const cm = ref?.attributes.color_mode;
    if (cm === 'hs' || cm === 'rgb' || cm === 'xy') setMode('color');
    else if (cm === 'color_temp') setMode('white');
  };

  const hs = (Array.isArray(reference?.attributes.hs_color) ? reference.attributes.hs_color : [35, 60]) as [number, number];
  const minK = (reference?.attributes.min_color_temp_kelvin as number | undefined) ?? 2000;
  const maxK = (reference?.attributes.max_color_temp_kelvin as number | undefined) ?? 6500;
  const kelvin = (reference?.attributes.color_temp_kelvin as number | undefined) ?? 2700;
  const effects = (reference?.attributes.effect_list as string[] | undefined) ?? [];

  const turnOn = (data: Record<string, unknown>) => callService('light', 'turn_on', { entity_id: target, ...data });
  const setBrightness = (v: number) =>
    v <= 0.01 ? callService('light', 'turn_off', { entity_id: target }) : turnOn({ brightness_pct: Math.round(v * 100) });

  const headerName = scoped ? nameOf(scoped) : (title ?? nameOf(group, 'Lights'));
  const headerSub = scoped
    ? `${title ? `${title} · ` : ''}${lightSummary(scoped)}`
    : `${lights.filter(isOn).length} of ${lights.length} on · ${avgPct}%`;
  const accent = anyOn ? lightColor(reference) : undefined;
  // schedules follow the scope: one light, the room's HA group, or every light in the room
  const roomWide = scope === 'all' && !groupId && entityIds.length > 1;
  const scheduleKey = scope === 'all' ? (groupId ?? (roomWide ? groupKey(entityIds) : entityIds[0])) : scope;

  if (showAutomations) {
    return (
      <DeviceAutomations
        scheduleKey={scheduleKey}
        targets={roomWide ? entityIds : undefined}
        device={headerName}
        dimmable={canDim}
        onBack={() => setShowAutomations(false)}
      />
    );
  }

  const wheelSize = isPhone ? Math.min(width - 32 - 120 - 16, 220) : 250;
  const brightnessH = isPhone ? 300 : 440;

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Bubble icon="bulb" color={accent} iconColor={anyOn ? colors.warmIcon : undefined} size={44} loading={pendingAny} />
      <View style={{ flex: 1 }}>
        <T v="title" numberOfLines={1}>{headerName}</T>
        <T v="caption" numberOfLines={1}>{headerSub}</T>
      </View>
      <AutomationsButton scheduleKey={scheduleKey} device={headerName} size={38} onPress={() => setShowAutomations(true)} />
      <Toggle label={headerName} value={anyOn} onChange={(v) => callService('light', v ? 'turn_on' : 'turn_off', { entity_id: target })} />
      <IconButton icon="x" size={38} onPress={onClose} accessibilityLabel="Close" />
    </View>
  );

  const scopeChips = !single && (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 14 }}>
      <Chip label={`All lights · ${entityIds.length}`} active={scope === 'all'} onPress={() => selectScope('all')} />
      {entityIds.map((id, i) => (
        <Chip key={id} label={nameOf(lights[i], id)} dot={lightColor(lights[i])} active={scope === id} onPress={() => selectScope(id)} />
      ))}
    </ScrollView>
  );

  const brightness = (
    <Slider
      a11yLabel={`${title ?? 'Lights'} brightness`}
      fill
      vertical
      disabled={!canDim}
      value={avgPct / 100}
      color={anyOn ? lightColor(reference) : p.textFaint}
      label={`${avgPct}%`}
      onCommit={setBrightness}
      style={{ width: isPhone ? 120 : 150, height: brightnessH, borderRadius: 36 }}
    />
  );

  const colorControls = (
    <View style={{ gap: 16, alignItems: 'center', flex: isPhone ? 1 : undefined, width: isPhone ? undefined : 270 }}>
      {canColor && canTemp && (
        <Segmented
          style={{ alignSelf: 'stretch' }}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'color', label: 'Color' },
            { value: 'white', label: 'White' },
          ]}
        />
      )}
      {mode === 'color' && canColor ? (
        <ColorWheel size={wheelSize} hs={hs} onChange={(v) => turnOn({ hs_color: v })} />
      ) : canTemp ? (
        <View style={{ alignSelf: 'stretch', gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T v="caption">Color temperature</T>
            <T v="label">{kelvin}K</T>
          </View>
          <Slider
            a11yLabel="Color temperature"
            value={(kelvin - minK) / (maxK - minK)}
            thickness={14}
            trackColors={[kelvinToHex(minK), kelvinToHex((minK + maxK) / 2), kelvinToHex(maxK)]}
            onCommit={(v) => turnOn({ color_temp_kelvin: Math.round(minK + v * (maxK - minK)) })}
          />
        </View>
      ) : (
        <T v="caption">This light only supports brightness.</T>
      )}
      {(canColor || canTemp) && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
          {LIGHT_PRESETS.map((preset) => (
            <Pressable
              key={preset.color}
              accessibilityLabel={preset.label}
              onPress={() => turnOn(preset.data)}
              style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: preset.color, borderWidth: 2, borderColor: 'rgba(255,255,255,0.85)' }}
            />
          ))}
        </View>
      )}
    </View>
  );

  const lightList = !single && (
    <View style={{ gap: 10, flex: isPhone ? undefined : 1, minWidth: 0 }}>
      <T v="section">Lights</T>
      <LightFaders
        ids={entityIds}
        lights={lights}
        selected={scope === 'all' ? undefined : scope}
        onSelect={(id) => selectScope(scope === id ? 'all' : id)}
        selectHint={(active) => (active ? 'Shows controls for all lights' : 'Points the color and brightness controls at this light')}
        height={isPhone ? 200 : 300}
        stretch={!isPhone}
        bleed={isPhone ? 16 : 0}
      />
      {effects.length > 0 && (
        <>
          <T v="section" style={{ marginTop: 10 }}>Effects</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {effects.slice(0, 8).map((fx) => (
              <Chip key={fx} label={fx} active={reference?.attributes.effect === fx} onPress={() => turnOn({ effect: fx })} />
            ))}
          </View>
        </>
      )}
    </View>
  );

  if (isPhone) {
    return (
      <View>
        {header}
        {scopeChips || <View style={{ height: 16 }} />}
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
          {brightness}
          {colorControls}
        </View>
        <View style={{ height: 20 }} />
        {lightList}
      </View>
    );
  }
  return (
    <View>
      {header}
      {scopeChips || <View style={{ height: 16 }} />}
      <View style={{ flexDirection: 'row', gap: 28, alignItems: 'flex-start' }}>
        {brightness}
        {colorControls}
        {lightList || <View style={{ flex: 1 }} />}
      </View>
    </View>
  );
}

/** the entity a "whole room" command targets — used to show the header spinner */
function target0(ids: string[], groupId?: string) {
  return groupId ?? ids[0];
}
