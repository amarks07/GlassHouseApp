import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Bubble, IconButton, Segmented, Spinner, T, Toggle, useHaptic } from '@/components/controls';
import { Icon, type IconName } from '@/components/Icon';
import { domainOf, nameOf, weatherLabel } from '@/ha/format';
import { useEntities, useEntity, useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { useSheets } from '@/sheets/context';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { styles, TilePlaceholder, TileShell, useTileStatus, type WidgetProps } from './TileShell';

/* ---------------- Climate ---------------- */

export function ClimateTile({ config, w, h, editing }: WidgetProps) {
  const e = useEntity(config.entityId);
  const { callService } = useHass();
  const status = useTileStatus([config.entityId]);
  const pending = useIsPending(config.entityId);
  const name = config.title ?? nameOf(e, config.entityId);
  const target = Number(e?.attributes.temperature ?? 0);
  const current = e?.attributes.current_temperature as number | undefined;
  const action = (e?.attributes.hvac_action as string | undefined) ?? e?.state ?? '';
  const step = (e?.attributes.target_temp_step as number | undefined) ?? 1;
  const set = (t: number) => config.entityId && callService('climate', 'set_temperature', { entity_id: config.entityId, temperature: t });
  const modes = ((e?.attributes.hvac_modes as string[] | undefined) ?? []).slice(0, 4);
  const statusText = `${action ? action[0].toUpperCase() + action.slice(1) : ''}${current !== undefined ? ` · now ${current}°` : ''}`;
  const heatColor = e?.state === 'cool' ? colors.blue : colors.heat;
  if (status !== 'ok') return <TilePlaceholder status={status} title={config.title ?? 'thermostat'} entityId={config.entityId} editing={editing} w={w} h={h} />;

  const stepper = (
    <View style={[styles.row, { justifyContent: 'space-between' }]}>
      <IconButton icon="minus" size={40} onPress={() => set(target - step)} accessibilityLabel="Lower temperature" />
      <T style={{ fontSize: w === 1 ? 26 : 30, fontWeight: '300' }}>{target}°</T>
      <IconButton icon="plus" size={40} onPress={() => set(target + step)} accessibilityLabel="Raise temperature" />
    </View>
  );

  return (
    <TileShell editing={editing}>
      <View style={styles.row}>
        <Bubble icon="thermo" color={heatColor} loading={pending} />
        {w >= 2 && (
          <View style={styles.grow}>
            <T v="body" numberOfLines={1}>{name}</T>
            <T v="caption" numberOfLines={1}>{statusText}</T>
          </View>
        )}
      </View>
      <View style={styles.grow} />
      {w === 1 && h === 1 ? (
        <>
          <T style={{ fontSize: 28, fontWeight: '300' }}>{target}°</T>
          <T v="caption" numberOfLines={1}>{name}</T>
        </>
      ) : (
        stepper
      )}
      {h >= 2 && w >= 2 && modes.length > 0 && (
        <Segmented
          style={{ marginTop: 12 }}
          value={e?.state ?? 'off'}
          options={modes.map((m) => ({ value: m, label: m === 'heat_cool' ? 'Auto' : m[0].toUpperCase() + m.slice(1) }))}
          onChange={(m) => config.entityId && callService('climate', 'set_hvac_mode', { entity_id: config.entityId, hvac_mode: m })}
        />
      )}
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

export function WeatherTile({ config, w, h, editing }: WidgetProps) {
  const e = useEntity(config.entityId);
  const status = useTileStatus([config.entityId]);
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
  const date = now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  const temp = e?.attributes.temperature as number | undefined;
  const hi = e?.attributes.forecast_high as number | undefined;
  const lo = e?.attributes.forecast_low as number | undefined;
  const humidity = e?.attributes.humidity as number | undefined;
  const cond = e ? weatherLabel(e.state) : '';
  const sub = hi !== undefined && lo !== undefined ? `H ${hi}° · L ${lo}°` : humidity !== undefined ? `Humidity ${humidity}%` : '';
  const p = usePalette();
  if (status !== 'ok') return <TilePlaceholder status={status} title={config.title ?? 'weather'} entityId={config.entityId} editing={editing} w={w} h={h} />;

  if (w === 1 && h === 1) {
    return (
      <TileShell editing={editing}>
        <Icon name={weatherIcon(e?.state ?? '')} size={24} color={p.icon} />
        <View style={styles.grow} />
        <T style={{ fontSize: 28, fontWeight: '300' }}>{temp !== undefined ? `${Math.round(temp)}°` : '--'}</T>
        <T v="caption" numberOfLines={1}>{cond}</T>
      </TileShell>
    );
  }
  if (h === 1) {
    return (
      <TileShell editing={editing}>
        <View style={[styles.between, { flex: 1 }]}>
          <View>
            <T style={{ fontSize: 40, fontWeight: '300', letterSpacing: -1.5 }}>{time}</T>
            <T v="caption">{date}</T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Icon name={weatherIcon(e?.state ?? '')} size={22} color={p.icon} />
            <T style={{ fontSize: 26, fontWeight: '300' }}>{temp !== undefined ? `${Math.round(temp)}°` : '--'}</T>
            <T v="caption">{cond}</T>
          </View>
        </View>
      </TileShell>
    );
  }
  return (
    <TileShell editing={editing}>
      <View style={styles.between}>
        <T v="caption">{date}</T>
        <Icon name={weatherIcon(e?.state ?? '')} size={22} color={p.icon} />
      </View>
      <T style={{ fontSize: 54, fontWeight: '200', letterSpacing: -2, marginTop: 2 }}>{time}</T>
      <View style={styles.grow} />
      <View style={[styles.between, { alignItems: 'flex-end' }]}>
        <T style={{ fontSize: 34, fontWeight: '300' }}>{temp !== undefined ? `${Math.round(temp)}°` : '--'}</T>
        <View style={{ alignItems: 'flex-end' }}>
          <T v="body">{cond}</T>
          <T v="caption">{sub}</T>
        </View>
      </View>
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
  if (status !== 'ok') return <TilePlaceholder status={status} title={config.title ?? 'scenes'} editing={editing} w={w} h={h} />;

  return (
    <TileShell editing={editing}>
      {h >= 2 && <T v="body" style={{ marginBottom: 8 }}>{config.title ?? 'Scenes'}</T>}
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {scenes.slice(0, maxItems).map((s, i) => {
          const active = latest.id === ids[i];
          const icon = sceneIcons[(s?.attributes.icon as string) ?? ''] ?? 'zap';
          return (
            <Pressable
              key={ids[i]}
              onPress={() => {
                haptic('medium');
                setRunning(ids[i]);
                callService('scene', 'turn_on', { entity_id: ids[i] }).finally(() => setTimeout(() => setRunning(null), 400));
              }}
              style={{
                width: `${100 / cols - 3}%`,
                flexGrow: 1,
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
    <TileShell editing={editing} onPress={open} onLongPress={open} accessibilityLabel={`Open ${config.title}`}>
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
  const { callService } = useHass();
  const status = useTileStatus([config.entityId]);
  const pending = useIsPending(config.entityId);
  const domain = config.entityId ? domainOf(config.entityId) : '';
  const toggleable = TOGGLEABLE.includes(domain);
  const on = e?.state === 'on';
  const unit = (e?.attributes.unit_of_measurement as string | undefined) ?? '';
  const toggle = () => config.entityId && callService(domain === 'automation' ? 'automation' : 'homeassistant', 'toggle', { entity_id: config.entityId });
  if (status !== 'ok') return <TilePlaceholder status={status} title={config.title} entityId={config.entityId} editing={editing} w={w} h={h} />;
  return (
    <TileShell editing={editing} active={toggleable && on} onPress={toggleable ? toggle : undefined}>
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
