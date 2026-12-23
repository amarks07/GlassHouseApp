import { Pressable, View } from 'react-native';

import { Bubble, Slider, T, Toggle } from '@/components/controls';
import { HOLD_MS } from '@/components/holdAction';
import { brightnessPct, isOn, lightColor, lightSummary, nameOf, supportsBrightness } from '@/ha/format';
import { useEntity, useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { useSheets } from '@/sheets/context';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { LIGHT_PRESETS } from './lightPresets';
import { styles, TilePlaceholder, TileShell, useTileStatus, type WidgetProps } from './TileShell';

export function LightTile({ config, w, h, editing }: WidgetProps) {
  const e = useEntity(config.entityId);
  const { callService } = useHass();
  const sheets = useSheets();
  const p = usePalette();
  const status = useTileStatus([config.entityId]);
  const pending = useIsPending(config.entityId);
  const on = isOn(e);
  const pct = brightnessPct(e);
  const members = (e?.attributes.entity_id as string[] | undefined) ?? undefined;
  const name = config.title ?? nameOf(e, config.entityId);
  const summary = members ? `${members.length} lights · ${lightSummary(e)}` : lightSummary(e);
  const dimmable = supportsBrightness(e);

  const toggle = () => config.entityId && callService('light', 'toggle', { entity_id: config.entityId });
  const setBrightness = (v: number) =>
    config.entityId &&
    (v <= 0.01
      ? callService('light', 'turn_off', { entity_id: config.entityId })
      : callService('light', 'turn_on', { entity_id: config.entityId, brightness_pct: Math.round(v * 100) }));
  const openSheet = () => {
    if (config.entityId) sheets.open({ kind: 'light', entityIds: members ?? [config.entityId], groupId: members ? config.entityId : undefined, title: name });
  };

  const bubble = <Bubble icon={config.icon ?? 'bulb'} loading={pending} color={on ? lightColor(e) : undefined} iconColor={on ? colors.warmIcon : undefined} />;
  const fillColor = on ? lightColor(e) : p.scheme === 'light' ? 'rgba(28,28,30,0.22)' : 'rgba(255,255,255,0.4)';

  const swatches = (count: number) => (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {LIGHT_PRESETS.slice(0, count).map((preset) => (
        <Pressable
          key={preset.color}
          hitSlop={11}
          accessibilityRole="button"
          accessibilityLabel={`Set to ${preset.label}`}
          onPress={() => config.entityId && callService('light', 'turn_on', { entity_id: config.entityId, ...preset.data })}
          onLongPress={openSheet}
          delayLongPress={HOLD_MS}
          style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: preset.color, borderWidth: 2, borderColor: 'rgba(255,255,255,0.9)' }}
        />
      ))}
    </View>
  );

  const brightness = (thick: number, vertical = false, flex?: boolean) =>
    dimmable && (
      <Slider
        a11yLabel={`${name} brightness`}
        fill
        vertical={vertical}
        value={pct / 100}
        color={fillColor}
        onCommit={setBrightness}
        label={vertical ? `${pct}%` : undefined}
        labelDark={on}
        style={vertical ? { flex: 1, marginVertical: 10 } : { height: thick, marginBottom: 10, ...(flex ? { flex: 1 } : null) }}
      />
    );

  if (status !== 'ok') return <TilePlaceholder status={status} title={config.title ?? nameOf(e) ?? undefined} entityId={config.entityId} editing={editing} w={w} h={h} />;

  let body;
  if (w === 1 && h === 1) {
    body = (
      <>
        {bubble}
        <View style={styles.grow} />
        <T v="body" dark={on} numberOfLines={1}>{name}</T>
        <T v="caption" dark={on} numberOfLines={1}>{on ? `${pct}%` : 'Off'}</T>
      </>
    );
  } else if (h === 1) {
    body = (
      <>
        <View style={styles.between}>
          {bubble}
          <Toggle label={name} value={on} onChange={toggle} loading={pending} />
        </View>
        <View style={styles.grow} />
        <T v="body" dark={on} numberOfLines={1}>{name}</T>
        <T v="caption" dark={on} numberOfLines={1}>{summary}</T>
      </>
    );
  } else if (w >= 4 && h <= 2) {
    body = (
      <View style={{ flex: 1, flexDirection: 'row', gap: 18 }}>
        <View style={{ width: '36%' }}>
          {bubble}
          <View style={styles.grow} />
          <T v="heading" dark={on} numberOfLines={1}>{name}</T>
          <T v="caption" dark={on} numberOfLines={2}>{summary}</T>
        </View>
        <View style={{ flex: 1, justifyContent: 'center', gap: 4 }}>
          <View style={styles.between}>
            <T v="caption" dark={on}>Brightness {pct}%</T>
            <Toggle label={name} value={on} onChange={toggle} scale={0.85} />
          </View>
          {brightness(30)}
          {swatches(6)}
        </View>
      </View>
    );
  } else if (h >= 3 && w <= 2) {
    body = (
      <>
        <View style={styles.between}>
          {bubble}
          <Toggle label={name} value={on} onChange={toggle} />
        </View>
        <T v="heading" dark={on} numberOfLines={1} style={{ marginTop: 10 }}>{name}</T>
        <T v="caption" dark={on} numberOfLines={1}>{summary}</T>
        {dimmable ? brightness(0, true) : <View style={styles.grow} />}
        {swatches(w >= 2 ? 5 : 3)}
      </>
    );
  } else {
    body = (
      <>
        <View style={styles.between}>
          {bubble}
          <Toggle label={name} value={on} onChange={toggle} />
        </View>
        <View style={styles.grow} />
        <T v="heading" dark={on} numberOfLines={1}>{name}</T>
        <T v="caption" dark={on} numberOfLines={1} style={{ marginBottom: 8 }}>{summary}</T>
        {brightness(30)}
        {w >= 2 && swatches(w >= 3 ? 6 : 5)}
      </>
    );
  }

  return (
    <TileShell active={on} editing={editing} onPress={toggle} onLongPress={openSheet} accessibilityLabel={`${name}, ${summary}`}>
      {body}
    </TileShell>
  );
}
