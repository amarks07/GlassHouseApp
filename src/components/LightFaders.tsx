import type { HassEntity } from 'home-assistant-js-websocket';
import { Pressable, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';

import { Bubble, Slider, T, Toggle } from '@/components/controls';
import { HOLD_MS, HoldAction } from '@/components/holdAction';
import { brightnessPct, isOn, lightColor, lightSummary, nameOf, supportsBrightness } from '@/ha/format';
import { useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';

function FaderBubble({ id, on, color }: { id: string; on: boolean; color: string }) {
  const pending = useIsPending(id);
  return <Bubble size={32} icon="bulb" loading={pending} color={on ? color : undefined} iconColor={on ? colors.warmIcon : undefined} />;
}

/**
 * One vertical fader per light, side by side: name (tap to select), brightness fader,
 * percentage and an on/off switch. Narrow columns instead of wide rows; scrolls sideways
 * when there are more lights than fit. Used in the light popup and the Rooms view.
 */
export function LightFaders({
  ids,
  lights,
  selected,
  onSelect,
  onHold,
  selectHint,
  height,
  stretch,
  bleed = 0,
}: {
  ids: string[];
  lights: (HassEntity | undefined)[];
  selected?: string;
  onSelect?: (id: string) => void;
  /** press and hold on a light (dashboard widgets) */
  onHold?: (id: string) => void;
  selectHint?: (active: boolean) => string;
  height: number;
  /** share the row's width (wide screens) instead of fixed-width columns */
  stretch?: boolean;
  /** let the row scroll to the screen edge past a parent's horizontal padding */
  bleed?: number;
}) {
  const p = usePalette();
  const { callService } = useHass();

  const faders = ids.map((id, i) => {
    const l = lights[i];
    const on = isOn(l);
    const active = selected === id;
    const name = nameOf(l, id);
    const dim = supportsBrightness(l);
    const pct = on ? brightnessPct(l) : 0;
    return (
      <HoldAction.Provider key={id} value={onHold ? () => onHold(id) : undefined}>
      <View
        style={{
          width: stretch ? undefined : 92,
          flex: stretch ? 1 : undefined,
          minWidth: 84,
          maxWidth: 120,
          alignItems: 'center',
          gap: 10,
          paddingVertical: 12,
          paddingHorizontal: 8,
          borderRadius: 22,
          backgroundColor: active ? p.surfaceStrong : p.surfaceSoft,
          borderWidth: 1,
          borderColor: active ? p.border : 'transparent',
        }}>
        <Pressable
          onPress={onSelect ? () => onSelect(id) : undefined}
          onLongPress={onHold ? () => onHold(id) : undefined}
          delayLongPress={HOLD_MS}
          disabled={!onSelect}
          accessibilityRole={onSelect ? 'button' : undefined}
          accessibilityLabel={`${name}, ${lightSummary(l)}`}
          accessibilityHint={selectHint?.(active)}
          accessibilityState={onSelect ? { selected: active } : undefined}
          style={{ alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'stretch' }}>
          <FaderBubble id={id} on={on} color={lightColor(l)} />
          <T v="caption" numberOfLines={2} style={{ textAlign: 'center', fontWeight: '600', color: p.text, lineHeight: 16, minHeight: 32 }}>
            {name}
          </T>
        </Pressable>
        {dim ? (
          <Slider
            fill
            vertical
            value={pct / 100}
            color={on ? lightColor(l) : p.textFaint}
            a11yLabel={`${name} brightness`}
            onCommit={(v) =>
              v <= 0.01
                ? callService('light', 'turn_off', { entity_id: id })
                : callService('light', 'turn_on', { entity_id: id, brightness_pct: Math.round(v * 100) })
            }
            style={{ width: 52, height, borderRadius: 18 }}
          />
        ) : (
          <View style={{ width: 52, height, borderRadius: 18, backgroundColor: p.track, alignItems: 'center', justifyContent: 'center' }}>
            <T v="caption" style={{ textAlign: 'center' }}>On / off</T>
          </View>
        )}
        <T v="caption" style={{ fontVariant: ['tabular-nums'] }}>{on ? (dim ? `${pct}%` : 'On') : 'Off'}</T>
        <Toggle label={name} value={on} scale={0.85} onChange={(v) => callService('light', v ? 'turn_on' : 'turn_off', { entity_id: id })} />
      </View>
      </HoldAction.Provider>
    );
  });

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 10, flexGrow: 1, paddingBottom: 2, paddingHorizontal: bleed }}
      style={bleed ? { marginHorizontal: -bleed } : undefined}>
      {faders}
    </ScrollView>
  );
}
