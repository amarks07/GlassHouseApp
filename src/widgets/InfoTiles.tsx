import { useEffect, useState } from 'react';
import { Pressable, StyleSheet as RNStyleSheet, View } from 'react-native';

import { Bubble, IconButton, Segmented, Spinner, T, Toggle, useHaptic } from '@/components/controls';
import { Icon, type IconName } from '@/components/Icon';
import { LastRowSpacers } from '@/components/LastRowSpacers';
import { domainOf, nameOf, weatherLabel } from '@/ha/format';
import { useForecast, type ForecastItem, type ForecastType } from '@/ha/forecast';
import { useEntities, useEntity, useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { openDeviceMenu, useSheets } from '@/sheets/context';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { useClimatePrefs } from '@/climate/ClimateControls';
import { HOLD_MS } from '@/components/holdAction';
import { ModeButtons } from '@/components/ModeButtons';
import { climateStatus, DEFAULT_CLIMATE_CONTROLS, hvacLabel, fanModes, fanOptions, hvacColor, hvacModes, hvacOptions, isRange, presetLabel, presetModes } from './climate';
import { styles, TilePlaceholder, TileShell, useTileStatus, type WidgetProps } from './TileShell';

/* ---------------- Climate ---------------- */

export function ClimateTile({ config, w, h, editing }: WidgetProps) {
  const e = useEntity(config.entityId);
  const { callService } = useHass();
  const sheets = useSheets();
  const status = useTileStatus([config.entityId]);
  const pending = useIsPending(config.entityId);
  const name = config.title ?? nameOf(e, config.entityId);
  const target = Number(e?.attributes.temperature ?? 0);
  const low = Number(e?.attributes.target_temp_low ?? 0);
  const high = Number(e?.attributes.target_temp_high ?? 0);
  const step = (e?.attributes.target_temp_step as number | undefined) ?? 1;
  const range = isRange(e);
  const svc = (service: string, data: Record<string, unknown>) => config.entityId && callService('climate', service, { entity_id: config.entityId, ...data });
  const open = () => {
    if (config.entityId) sheets.open({ kind: 'thermostat', entityId: config.entityId, widgetId: config.id });
  };
  const controls = config.climateControls ?? DEFAULT_CLIMATE_CONTROLS;
  const { prefs } = useClimatePrefs(config.entityId);
  const modeOpts = hvacOptions(hvacModes(e), { hidden: prefs.hiddenModes });
  const fanOpts = fanOptions(fanModes(e), prefs.hiddenFans);
  const presetOpts = prefs.presets ? presetModes(e) : [];
  const p = usePalette();
  if (status !== 'ok') return <TilePlaceholder status={status} title={config.title ?? 'thermostat'} entityId={config.entityId} editing={editing} w={w} h={h} />;

  const off = e?.state === 'off' || e?.state === 'fan_only';
  const setText = off ? hvacLabel(e?.state ?? 'off') : range ? `${low}–${high}°` : `${target}°`;
  // rows of mode / fan / preset controls that fit under the setpoint
  const rowsFit = w >= 2 ? (h >= 3 ? 3 : h === 2 ? (w >= 4 ? 2 : 1) : 0) : 0;
  const rows = controls
    .filter((c) => (c === 'mode' ? modeOpts.length : c === 'fan' ? fanOpts.length : presetOpts.length) > 0)
    .slice(0, rowsFit);

  const header = (
    <Pressable
      onPress={editing ? undefined : open}
      onLongPress={open}
      delayLongPress={HOLD_MS}
      disabled={editing}
      accessibilityRole="button"
      accessibilityHint="Opens thermostat controls and schedules"
      style={[styles.row, { minHeight: 44 }]}>
      <Bubble icon="thermo" color={hvacColor(e?.state ?? 'heat')} loading={pending} />
      {w >= 2 && (
        <View style={styles.grow}>
          <T v="body" numberOfLines={1}>{name}</T>
          <T v="caption" numberOfLines={1}>{climateStatus(e)}</T>
        </View>
      )}
      {w >= 2 && <Icon name="chevronRight" size={16} color={p.textFaint} />}
    </Pressable>
  );

  const stepper = off ? (
    <T style={{ fontSize: 28, fontWeight: '300' }}>{setText}</T>
  ) : range ? (
    <View style={[styles.row, { justifyContent: 'space-between' }]}>
      {(['low', 'high'] as const).map((k) => {
        const v = k === 'low' ? low : high;
        const set = (nv: number) => svc('set_temperature', k === 'low' ? { target_temp_low: Math.min(nv, high - step), target_temp_high: high } : { target_temp_low: low, target_temp_high: Math.max(nv, low + step) });
        const label = k === 'low' ? 'heat-to' : 'cool-to';
        return (
          <View key={k} style={[styles.row, { gap: 2 }]}>
            <IconButton icon="minus" size={36} onPress={() => set(v - step)} accessibilityLabel={`Lower ${label} temperature`} />
            <T style={{ fontSize: 24, fontWeight: '300', minWidth: 40, textAlign: 'center', color: k === 'low' ? '#ff9f6b' : '#7cc4ff' }}>{v}°</T>
            <IconButton icon="plus" size={36} onPress={() => set(v + step)} accessibilityLabel={`Raise ${label} temperature`} />
          </View>
        );
      })}
    </View>
  ) : (
    <View style={[styles.row, { justifyContent: 'space-between' }]}>
      <IconButton icon="minus" size={40} onPress={() => svc('set_temperature', { temperature: target - step })} accessibilityLabel="Lower temperature" />
      <T style={{ fontSize: 30, fontWeight: '300' }}>{target}°</T>
      <IconButton icon="plus" size={40} onPress={() => svc('set_temperature', { temperature: target + step })} accessibilityLabel="Raise temperature" />
    </View>
  );

  if (w === 1 && h === 1) {
    return (
      <TileShell editing={editing} onPress={open} onLongPress={open} accessibilityLabel={`${name}, set to ${setText}. Opens thermostat controls`}>
        <Bubble icon="thermo" color={hvacColor(e?.state ?? 'heat')} loading={pending} />
        <View style={styles.grow} />
        <T style={{ fontSize: 28, fontWeight: '300' }} numberOfLines={1}>{setText}</T>
        <T v="caption" numberOfLines={1}>{name}</T>
      </TileShell>
    );
  }

  return (
    <TileShell editing={editing} onLongPress={open}>
      {header}
      <View style={styles.grow} />
      {stepper}
      {rows.map((c) => (
        <View key={c} style={{ marginTop: 10 }}>
          {c === 'mode' && (
            <ModeButtons compact label="Mode" value={e?.state} options={modeOpts} onChange={(m) => svc('set_hvac_mode', { hvac_mode: m })} />
          )}
          {c === 'fan' && (
            <ModeButtons compact label="Fan" value={e?.attributes.fan_mode as string | undefined} options={fanOpts} onChange={(m) => svc('set_fan_mode', { fan_mode: m })} />
          )}
          {c === 'preset' && (
            <Segmented
              value={(e?.attributes.preset_mode as string | undefined) ?? 'none'}
              options={presetOpts.slice(0, w >= 4 ? 5 : 3).map((pr) => ({ value: pr, label: presetLabel(pr) }))}
              onChange={(pr) => svc('set_preset_mode', { preset_mode: pr })}
            />
          )}
        </View>
      ))}
    </TileShell>
  );
}

/* ---------------- Weather + clock ---------------- */

function weatherIcon(state: string): IconName {
  if (state.includes('rain') || state === 'pouring') return 'rain';
  if (state.includes('snow')) return 'snow';
  if (state === 'sunny') return 'sun';
  if (state === 'clear-night') return 'moon';
  if (state === 'partlycloudy') return 'cloudSun';
  return 'cloud';
}

type ForecastMode = 'none' | 'hourly' | 'daily' | 'both';

/** 'auto' picks what fits: both on big tiles, the week on wide or tall ones, the next hours on 2×2, nothing on small ones. */
function forecastFor(setting: WidgetProps['config']['forecast'], w: number, h: number): ForecastMode {
  if (setting && setting !== 'auto') {
    if (w === 1 && h === 1) return 'none';
    // "Both" fits anything at least two columns wide (compact strips on small tiles)
    if (setting === 'both' && w < 2) return 'hourly';
    return setting;
  }
  if (w >= 4 && h >= 3) return 'both';
  if (w >= 4 || (w >= 2 && h >= 3)) return 'daily';
  if (w >= 2 && h >= 2) return 'hourly';
  return 'none';
}

const hourLabel = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric' }).replace(/\s/g, '').toLowerCase();
const dayLabel = (iso: string, i: number) => (i === 0 ? 'Today' : new Date(iso).toLocaleDateString([], { weekday: 'short' }));

/** One row of forecast columns: time/day, icon, temperature (and the low for days). */
function ForecastStrip({ items, kind, max, dense }: { items: ForecastItem[]; kind: ForecastType; max: number; dense?: boolean }) {
  const p = usePalette();
  const shown = items.slice(0, max);
  if (!shown.length) return <View style={{ height: dense ? 34 : 56, alignItems: 'center', justifyContent: 'center' }}><Spinner /></View>;
  const a11y = `${kind === 'hourly' ? 'Hourly' : 'Daily'} forecast: ${shown.map((f, i) => `${kind === 'hourly' ? hourLabel(f.datetime) : dayLabel(f.datetime, i)} ${Math.round(f.temperature)} degrees, ${weatherLabel(f.condition)}`).join('; ')}`;
  if (dense) {
    // two-line items (label, then icon + temp) so hourly and daily both fit in one row of height
    return (
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 2 }} accessible accessibilityLabel={a11y}>
        {shown.map((f, i) => (
          <View key={f.datetime} style={{ flex: 1, alignItems: 'center' }}>
            <T v="caption" numberOfLines={1} style={{ fontWeight: '600', fontSize: 11, lineHeight: 14 }}>
              {kind === 'hourly' ? (i === 0 ? 'Now' : hourLabel(f.datetime)) : dayLabel(f.datetime, i)}
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              <Icon name={weatherIcon(f.condition)} size={15} color={p.icon} />
              <T v="label" numberOfLines={1} style={{ fontSize: 13, lineHeight: 18 }}>{Math.round(f.temperature)}°</T>
            </View>
          </View>
        ))}
      </View>
    );
  }
  return (
    <View
      style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 4 }}
      accessible
      accessibilityLabel={a11y}>
      {shown.map((f, i) => (
        <View key={f.datetime} style={{ flex: 1, alignItems: 'center', gap: 3 }}>
          <T v="caption" numberOfLines={1} style={{ fontWeight: '600' }}>{kind === 'hourly' ? (i === 0 ? 'Now' : hourLabel(f.datetime)) : dayLabel(f.datetime, i)}</T>
          <Icon name={weatherIcon(f.condition)} size={20} color={p.icon} />
          <T v="label" numberOfLines={1}>
            {Math.round(f.temperature)}°{kind === 'daily' && f.templow !== undefined ? <T v="caption">{` ${Math.round(f.templow)}°`}</T> : null}
          </T>
        </View>
      ))}
    </View>
  );
}

/** Tall, narrow tiles: the week as a list. */
function ForecastList({ items, max }: { items: ForecastItem[]; max: number }) {
  const p = usePalette();
  return (
    <View style={{ gap: 2 }}>
      {items.slice(0, max).map((f, i) => (
        <View key={f.datetime} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28 }}>
          <T v="label" style={{ width: 54 }} numberOfLines={1}>{dayLabel(f.datetime, i)}</T>
          <Icon name={weatherIcon(f.condition)} size={18} color={p.icon} />
          <View style={{ flex: 1 }} />
          {f.precipitation_probability ? <T v="caption">{f.precipitation_probability}%</T> : null}
          <T v="label">{Math.round(f.temperature)}°</T>
          {f.templow !== undefined && <T v="caption" style={{ width: 30, textAlign: 'right' }}>{Math.round(f.templow)}°</T>}
        </View>
      ))}
    </View>
  );
}

export function WeatherTile({ config, w, h, editing }: WidgetProps) {
  const e = useEntity(config.entityId);
  const sheets = useSheets();
  // nothing to switch here, so only a hold does something: the forecast settings
  const openSettings = () => sheets.open({ kind: 'tileSettings', widgetId: config.id });
  const status = useTileStatus([config.entityId]);
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  const mode = forecastFor(config.forecast, w, h);
  const hourly = useForecast(config.entityId, mode === 'hourly' || mode === 'both' ? 'hourly' : null);
  const daily = useForecast(config.entityId, mode === 'daily' || mode === 'both' ? 'daily' : null);
  const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
  const date = now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  const temp = e?.attributes.temperature as number | undefined;
  const today = daily[0];
  const hi = (today?.temperature ?? e?.attributes.forecast_high) as number | undefined;
  const lo = (today?.templow ?? e?.attributes.forecast_low) as number | undefined;
  const humidity = e?.attributes.humidity as number | undefined;
  const cond = e ? weatherLabel(e.state) : '';
  const sub = hi !== undefined && lo !== undefined ? `H ${Math.round(hi)}° · L ${Math.round(lo)}°` : humidity !== undefined ? `Humidity ${humidity}%` : '';
  const p = usePalette();
  const tempText = temp !== undefined ? `${Math.round(temp)}°` : '--';
  if (status !== 'ok') return <TilePlaceholder status={status} title={config.title ?? 'weather'} entityId={config.entityId} editing={editing} w={w} h={h} />;

  if (w === 1 && h === 1) {
    return (
      <TileShell editing={editing} onLongPress={openSettings} longPressLabel="Open widget settings">
        <Icon name={weatherIcon(e?.state ?? '')} size={26} color={p.icon} />
        <View style={styles.grow} />
        <T style={{ fontSize: 30, fontWeight: '300' }}>{tempText}</T>
        <T v="caption" numberOfLines={1}>{cond}</T>
      </TileShell>
    );
  }

  // one row tall: clock and now on the left, a forecast strip filling the rest on wide tiles
  if (h === 1 && mode === 'both') {
    // one row tall with hourly + daily: now on the left, two compact strips on the right
    const n = Math.max(3, Math.min(7, w * 2 - 1 - (w >= 4 ? 2 : 0)));
    return (
      <TileShell editing={editing} onLongPress={openSettings} longPressLabel="Open widget settings">
        <View style={[styles.row, { flex: 1, gap: 12 }]}>
          {w >= 4 && (
            <View>
              <T style={{ fontSize: 34, fontWeight: '300', letterSpacing: -1.5 }}>{time}</T>
              <T v="caption" numberOfLines={1}>{date}</T>
            </View>
          )}
          <View style={{ alignItems: 'center', minWidth: 52 }} accessible accessibilityLabel={`${tempText}, ${cond}`}>
            <Icon name={weatherIcon(e?.state ?? '')} size={22} color={p.icon} />
            <T style={{ fontSize: 26, fontWeight: '300', lineHeight: 32 }}>{tempText}</T>
            {sub ? <T v="caption" numberOfLines={1} style={{ fontSize: 11 }}>{hi !== undefined && lo !== undefined ? `${Math.round(hi)}°/${Math.round(lo)}°` : ''}</T> : null}
          </View>
          <View style={{ flex: 1, gap: 6, justifyContent: 'center' }}>
            <ForecastStrip dense items={hourly} kind="hourly" max={n} />
            <View style={{ height: RNStyleSheet.hairlineWidth, backgroundColor: p.border }} />
            <ForecastStrip dense items={daily} kind="daily" max={n} />
          </View>
        </View>
      </TileShell>
    );
  }

  if (h === 1) {
    const strip = mode === 'none' ? null : mode === 'hourly' ? { items: hourly, kind: 'hourly' as const } : { items: daily, kind: 'daily' as const };
    return (
      <TileShell editing={editing} onLongPress={openSettings} longPressLabel="Open widget settings">
        <View style={[styles.row, { flex: 1, gap: 14 }]}>
          <View style={{ flex: strip ? undefined : 1 }}>
            <T style={{ fontSize: 38, fontWeight: '300', letterSpacing: -1.5 }}>{time}</T>
            <T v="caption" numberOfLines={1}>{date}</T>
          </View>
          <View style={{ alignItems: strip ? 'center' : 'flex-end' }}>
            <Icon name={weatherIcon(e?.state ?? '')} size={22} color={p.icon} />
            <T style={{ fontSize: 26, fontWeight: '300' }}>{tempText}</T>
            {!strip && <T v="caption">{cond}</T>}
          </View>
          {strip && (
            <View style={{ flex: 1 }}>
              <ForecastStrip items={strip.items} kind={strip.kind} max={Math.max(3, (w - 2) * 2)} />
            </View>
          )}
        </View>
      </TileShell>
    );
  }

  const narrow = w < 4;
  const showClock = !(narrow && mode === 'both');
  return (
    <TileShell editing={editing} onLongPress={openSettings} longPressLabel="Open widget settings">
      <View style={styles.between}>
        <T v="caption" numberOfLines={1} style={{ flex: 1 }}>{date}</T>
        <Icon name={weatherIcon(e?.state ?? '')} size={22} color={p.icon} />
      </View>
      {showClock && <T style={{ fontSize: mode === 'none' ? 56 : 44, fontWeight: '200', letterSpacing: -2, marginTop: 2 }}>{time}</T>}
      <View style={[styles.between, { alignItems: 'flex-end', marginTop: mode === 'none' ? 0 : 4 }]}>
        <T style={{ fontSize: mode === 'none' ? 36 : 30, fontWeight: '300' }}>{tempText}</T>
        <View style={{ alignItems: 'flex-end', flexShrink: 1 }}>
          <T v="body" numberOfLines={1}>{cond}</T>
          <T v="caption" numberOfLines={1}>{sub}</T>
        </View>
      </View>
      <View style={styles.grow} />
      {mode !== 'none' && (
        <View style={{ gap: 12, marginTop: 10 }}>
          {(mode === 'hourly' || mode === 'both') && (
            <ForecastStrip dense={mode === 'both' && h < 3} items={hourly} kind="hourly" max={narrow ? 4 : Math.min(8, w * 2 - 1)} />
          )}
          {(mode === 'daily' || mode === 'both') &&
            (narrow && h >= 3 ? (
              <ForecastList items={daily} max={Math.min(7, h * 2)} />
            ) : (
              <ForecastStrip dense={mode === 'both' && h < 3} items={daily} kind="daily" max={narrow ? 4 : 7} />
            ))}
        </View>
      )}
    </TileShell>
  );
}

/* ---------------- Scenes ---------------- */

const sceneIcons: Record<string, IconName> = { sun: 'sun', film: 'film', home: 'home', moon: 'moon' };

export function ScenesTile({ config, w, h, editing }: WidgetProps) {
  const ids = config.entityIds ?? [];
  const scenes = useEntities(ids);
  const { callService } = useHass();
  const haptic = useHaptic();
  const sheets = useSheets();
  const p = usePalette();
  const status = useTileStatus(ids);
  const [running, setRunning] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  // the most recently activated scene in the last 4 hours counts as "active"
  const latest = scenes.reduce<{ id?: string; t: number }>((acc, s, i) => {
    const t = s ? Date.parse(s.state) : NaN;
    return !isNaN(t) && t > acc.t && now - t < 4 * 3600e3 ? { id: ids[i], t } : acc;
  }, { t: 0 });
  const cols = w >= 4 ? 4 : w >= 2 ? 2 : 1;
  const maxItems = cols * (h >= 2 ? h : 1);
  const shown = scenes.slice(0, maxItems);
  // one row of scenes shares the full width; with more rows, every scene is as wide as the first row's
  const perRow = Math.max(1, Math.min(cols, shown.length));
  const cell = { width: `${100 / perRow - 3}%`, flexGrow: 1 } as const;
  if (status !== 'ok') return <TilePlaceholder status={status} title={config.title ?? 'scenes'} editing={editing} w={w} h={h} />;

  return (
    <TileShell editing={editing}>
      {h >= 2 && <T v="body" style={{ marginBottom: 8 }}>{config.title ?? 'Scenes'}</T>}
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {shown.map((s, i) => {
          const active = latest.id === ids[i];
          const icon = sceneIcons[(s?.attributes.icon as string) ?? ''] ?? 'zap';
          return (
            <Pressable
              key={ids[i]}
              onLongPress={() => {
                haptic('medium');
                openDeviceMenu(sheets, ids[i]);
              }}
              delayLongPress={HOLD_MS}
              onPress={() => {
                haptic('medium');
                setRunning(ids[i]);
                callService('scene', 'turn_on', { entity_id: ids[i] }).finally(() => setTimeout(() => setRunning(null), 400));
              }}
              style={{
                ...cell,
                minHeight: 44,
                borderRadius: 16,
                padding: 10,
                justifyContent: 'space-between',
                backgroundColor: active ? p.selected : p.surface,
              }}>
              {running === ids[i] ? <Spinner color={active ? p.onSelected : p.icon} /> : <Icon name={icon} size={18} color={active ? p.onSelected : p.icon} />}
              <T v="label" numberOfLines={1} style={{ color: active ? p.onSelected : p.text }}>{nameOf(s, ids[i])}</T>
            </Pressable>
          );
        })}
        <LastRowSpacers count={shown.length} columns={perRow} style={cell} />
      </View>
    </TileShell>
  );
}

/* ---------------- App / panel launcher ---------------- */

export function AppTile({ config, w, editing }: WidgetProps) {
  const sheets = useSheets();
  const p = usePalette();
  const open = () =>
    sheets.open({ kind: 'panel', title: config.title ?? 'Panel', path: config.path ?? '/', color: config.color, icon: config.icon });
  return (
    <TileShell editing={editing} onPress={open} onLongPress={() => sheets.open({ kind: 'tileSettings', widgetId: config.id })} longPressLabel="Open widget settings" accessibilityLabel={`Open ${config.title}`}>
      <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: config.color ?? colors.blue, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={config.icon ?? 'external'} size={22} />
      </View>
      <View style={styles.grow} />
      <T v="body" numberOfLines={1}>{config.title ?? 'Panel'}</T>
      <View style={styles.row}>
        <T v="caption">{w >= 2 ? 'Open in window' : 'Open'}</T>
        <Icon name="external" size={13} color={p.textDim} />
      </View>
    </TileShell>
  );
}

/* ---------------- Generic entity ---------------- */

const TOGGLEABLE = ['switch', 'input_boolean', 'fan', 'light', 'automation'];

export function EntityTile({ config, editing, w, h }: WidgetProps) {
  const e = useEntity(config.entityId);
  const sheets = useSheets();
  const { callService } = useHass();
  const status = useTileStatus([config.entityId]);
  const pending = useIsPending(config.entityId);
  const domain = config.entityId ? domainOf(config.entityId) : '';
  const toggleable = TOGGLEABLE.includes(domain);
  const on = e?.state === 'on';
  const unit = (e?.attributes.unit_of_measurement as string | undefined) ?? '';
  const toggle = () => config.entityId && callService(domain === 'automation' ? 'automation' : 'homeassistant', 'toggle', { entity_id: config.entityId });
  const openMenu = () => {
    if (config.entityId) openDeviceMenu(sheets, config.entityId, config.title);
  };
  if (status !== 'ok') return <TilePlaceholder status={status} title={config.title} entityId={config.entityId} editing={editing} w={w} h={h} />;
  return (
    <TileShell
      editing={editing}
      active={toggleable && on}
      onPress={toggleable ? toggle : undefined}
      onLongPress={openMenu}>
      <View style={styles.between}>
        <Bubble icon={config.icon ?? (domain === 'fan' ? 'fan' : domain === 'sensor' ? 'zap' : 'grid')} color={on ? colors.warm : undefined} iconColor={on ? colors.warmIcon : undefined} loading={pending} />
        {toggleable && <Toggle label={config.title ?? nameOf(e, config.entityId)} value={on} onChange={toggle} scale={0.9} />}
      </View>
      <View style={styles.grow} />
      <T v="body" dark={toggleable && on} numberOfLines={1}>{config.title ?? nameOf(e, config.entityId)}</T>
      <T v="caption" dark={toggleable && on} numberOfLines={1}>
        {e ? `${e.state}${unit ? ` ${unit}` : ''}` : 'Unavailable'}
      </T>
    </TileShell>
  );
}
