import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { Button, Chip, IconButton, Segmented, T } from '@/components/controls';
import { useConfirm } from '@/components/Confirm';
import { Icon, type IconName } from '@/components/Icon';
import { LastRowSpacers } from '@/components/LastRowSpacers';
import { scaleSize } from '@/layout/engine';
import type { Breakpoint } from '@/layout/engine';
import { breakpointLabel, useLayoutMetrics } from '@/layout/useLayoutMetrics';
import { layoutFor, useDashboards, type GroupButton, type TapAction, type WidgetConfig, type WidgetType } from '@/state/dashboards';
import { colors } from '@/theme';
import { WIDGET_LIST, WIDGETS } from '@/widgets/registry';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { EntityPicker, useInputStyle } from './EntityPicker';
import { GroupEditor } from './GroupEditor';

const APP_COLORS = ['#3b82f6', '#e5484d', '#34c759', '#ff9f0a', '#bf5af2', '#2a2d34'];
const APP_ICONS: IconName[] = ['cam', 'flow', 'zap', 'grid', 'tv', 'external'];

function Header({ title, subtitle, onClose, onBack }: { title: string; subtitle?: string; onClose: () => void; onBack?: () => void }) {
  return (
    <View style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {onBack && <IconButton icon="chevronLeft" size={38} onPress={onBack} accessibilityLabel="Back" />}
        <T v="title" style={{ flex: 1 }} accessibilityRole="header">{title}</T>
        <IconButton icon="x" size={38} onPress={onClose} accessibilityLabel="Close" />
      </View>
      {subtitle ? (
        <T v="caption" style={{ fontSize: 14, marginTop: 6, marginLeft: onBack ? 50 : 0 }}>
          {subtitle}
        </T>
      ) : null}
    </View>
  );
}

/* ---------------- Add widget ---------------- */

/** two tiles to a row */
const HALF = { flexBasis: '47%', flexGrow: 1 } as const;

export function AddWidgetSheet({ onClose, at }: { onClose: () => void; at?: { bp: Breakpoint; x: number; y: number } }) {
  const { addWidget } = useDashboards();
  const p = usePalette();
  const inputStyle = useInputStyle();
  const [type, setType] = useState<WidgetType | null>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [path, setPath] = useState('');
  const [color, setColor] = useState(APP_COLORS[0]);
  const [icon, setIcon] = useState<IconName>('external');
  const [buttons, setButtons] = useState<GroupButton[]>([]);
  const [appId, setAppId] = useState<string | undefined>(undefined);
  const { settings } = useSettings();

  if (!type) {
    return (
      <View>
        <Header title="Add widget" onClose={onClose} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {WIDGET_LIST.map((m) => (
            <Pressable
              key={m.type}
              accessibilityRole="button"
              onPress={() => setType(m.type)}
              style={{ ...HALF, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: p.surface }}>
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: p.bubbleIdle, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={m.icon} size={19} />
              </View>
              <View style={{ flex: 1 }}>
                <T v="body">{m.label}</T>
                <T v="caption" numberOfLines={1}>{m.description}</T>
              </View>
            </Pressable>
          ))}
          <LastRowSpacers count={WIDGET_LIST.length} columns={2} style={HALF} />
        </View>
      </View>
    );
  }

  const meta = WIDGETS[type];
  const isCustom = !!meta.custom;
  const isExternal = type === 'externalApp';
  const isApp = meta.domains.length === 0 && !isCustom && !isExternal;
  const ready = isExternal ? !!appId : isCustom ? buttons.length > 0 : isApp ? path.trim().length > 0 : ids.length > 0;
  const add = () => {
    const appSize = (() => {
      const a = settings.externalApps.find((x) => x.manifest.id === appId);
      const [w0, h0] = a?.manifest.widget?.sizes[0] ?? [2, 2];
      return { w: w0, h: h0 };
    })();
    if (isExternal) {
      addWidget({ type, appId, title: title.trim() || settings.externalApps.find((x) => x.manifest.id === appId)?.manifest.name }, appSize, at);
      onClose();
      return;
    }
    addWidget(
      isCustom
        ? { type, title: title.trim() || undefined, buttons }
        : isApp
        ? { type, title: title.trim() || 'Panel', path: path.trim(), color, icon }
        : meta.multi
          ? { type, entityIds: ids, title: title.trim() || undefined }
          : { type, entityId: ids[0], title: title.trim() || undefined },
      meta.defaultSize,
      at,
    );
    onClose();
  };

  return (
    <View style={{ gap: 14 }}>
      <Header title={meta.label} subtitle={meta.details ?? meta.description} onClose={onClose} onBack={() => setType(null)} />
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder={isApp ? 'Title (e.g. Frigate)' : isCustom ? 'Title (optional, e.g. Evening)' : 'Title (optional)'}
        placeholderTextColor={p.placeholder}
        style={inputStyle}
      />
      {isExternal ? (
        <>
          <T v="section">App</T>
          {settings.externalApps.filter((a) => a.manifest.widget).length === 0 ? (
            <T v="caption">No installed app has a widget yet. Add apps in Settings → Apps.</T>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {settings.externalApps
                .filter((a) => a.manifest.widget)
                .map((a) => (
                  <Chip key={a.manifest.id} icon="puzzle" label={a.manifest.name} active={appId === a.manifest.id} onPress={() => setAppId(a.manifest.id)} />
                ))}
            </View>
          )}
        </>
      ) : isCustom ? (
        <>
          <T v="section">Buttons</T>
          <GroupEditor value={buttons} onChange={setButtons} />
        </>
      ) : isApp ? (
        <>
          <TextInput
            value={path}
            onChangeText={setPath}
            placeholder="Panel path, add-on ingress path or URL (e.g. /frigate)"
            placeholderTextColor={p.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
            style={inputStyle}
          />
          <T v="section">Color</T>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {APP_COLORS.map((c) => (
              <Pressable key={c} onPress={() => setColor(c)} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c, borderWidth: 3, borderColor: c === color ? p.text : 'transparent' }} />
            ))}
          </View>
          <T v="section">Icon</T>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {APP_ICONS.map((i) => (
              <Pressable key={i} onPress={() => setIcon(i)} style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: i === icon ? p.selected : p.surface }}>
                <Icon name={i} size={20} color={i === icon ? p.onSelected : p.icon} />
              </Pressable>
            ))}
          </View>
        </>
      ) : (
        <>
          <T v="section">{meta.multi ? 'Choose entities' : 'Choose an entity'}</T>
          <EntityPicker domains={meta.domains} match={meta.match} value={ids} onChange={setIds} multi={meta.multi} />
        </>
      )}
      <Button label="Add to dashboard" kind="primary" icon="plus" onPress={ready ? add : undefined} style={{ opacity: ready ? 1 : 0.5 }} />
    </View>
  );
}

/* ---------------- Tile settings ---------------- */

export function TileSettingsSheet({ widgetId, onClose }: { widgetId: string; onClose: () => void }) {
  const confirm = useConfirm();
  const { active, updateWidget, removeWidget, resizeWidget } = useDashboards();
  const p = usePalette();
  const inputStyle = useInputStyle();
  const { bp, cols } = useLayoutMetrics();
  const config = active.widgets[widgetId];
  if (!config) return null;
  const meta = WIDGETS[config.type];
  const item = layoutFor(active, bp, cols).find((i) => i.id === widgetId);
  const isCustom = !!meta.custom;
  const isExternal = config.type === 'externalApp';
  const isApp = meta.domains.length === 0 && !isCustom && !isExternal;
  const groupCols = item ? (item.w >= 4 ? 4 : item.w >= 2 ? 2 : 1) : 2;
  const ids = meta.multi ? (config.entityIds ?? []) : config.entityId ? [config.entityId] : [];

  return (
    <View style={{ gap: 14 }}>
      <Header title={`${meta.label} settings`} onClose={onClose} />
      <T v="section">Title</T>
      <TextInput
        value={config.title ?? ''}
        onChangeText={(t) => updateWidget(widgetId, { title: t || undefined })}
        placeholder={isCustom ? 'No title' : "Use the entity's name"}
        placeholderTextColor={p.placeholder}
        style={inputStyle}
      />
      <T v="section">Size · {breakpointLabel[bp]}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[...new Map(meta.sizes.map(([w0, h0]) => {
          const sz = bp === 'phone' ? { w: w0, h: h0 } : scaleSize({ w: w0, h: h0 }, cols);
          return [`${sz.w}x${sz.h}`, [sz.w, sz.h] as [number, number]] as const;
        })).values()]
          .filter(([w]) => w <= cols)
          .map(([w, h]) => {
            const on = item?.w === w && item?.h === h;
            return (
              <Pressable
                key={`${w}x${h}`}
                onPress={() => resizeWidget(bp, widgetId, { w, h })}
                style={{ minWidth: 64, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.blue : p.surface }}>
                <T v="label" style={on ? { color: '#fff' } : undefined}>{`${w}×${h}`}</T>
              </Pressable>
            );
          })}
      </View>
      <T v="caption">Each screen size keeps its own arrangement. You can also drag the tile&apos;s corner.</T>
      {config.type === 'weather' && (
        <>
          <T v="section">Forecast</T>
          <Segmented<NonNullable<WidgetConfig['forecast']>>
            value={config.forecast ?? 'auto'}
            onChange={(v) => updateWidget(widgetId, { forecast: v })}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'hourly', label: 'Today' },
              { value: 'daily', label: 'Week' },
              { value: 'both', label: 'Both' },
              { value: 'none', label: 'Off' },
            ]}
          />
          <T v="caption">Auto shows the next hours on 2×2, the week on wide or tall tiles, and both on big ones. Today is hourly; Week is the next 7 days; Both fits on anything 2 wide, even 2×1. Bigger tiles show more.</T>
        </>
      )}
      {config.type === 'light' && (
        <>
          <T v="section">Tap action</T>
          <Segmented<TapAction>
            value={config.tapAction ?? 'toggle'}
            onChange={(v) => updateWidget(widgetId, { tapAction: v })}
            options={[
              { value: 'toggle', label: 'Toggle' },
              { value: 'popup', label: 'Open controls' },
            ]}
          />
        </>
      )}
      {isExternal ? (
        <T v="caption">Shows the widget from {config.title ?? 'this app'}. Manage the app in Settings → Apps.</T>
      ) : isCustom ? (
        <>
          <T v="section">Buttons</T>
          <GroupEditor value={config.buttons ?? []} onChange={(next) => updateWidget(widgetId, { buttons: next })} capacity={item ? groupCols * item.h : undefined} />
        </>
      ) : isApp ? (
        <>
          <T v="section">Panel path or URL</T>
          <TextInput
            value={config.path ?? ''}
            onChangeText={(t) => updateWidget(widgetId, { path: t })}
            autoCapitalize="none"
            autoCorrect={false}
            style={inputStyle}
          />
        </>
      ) : (
        <>
          <T v="section">{meta.multi ? 'Entities' : 'Entity'}</T>
          <EntityPicker
            domains={meta.domains}
            match={meta.match}
            multi={meta.multi}
            value={ids}
            maxHeight={240}
            onChange={(next) => updateWidget(widgetId, meta.multi ? { entityIds: next } : { entityId: next[0] })}
          />
        </>
      )}
      <Button
        label="Remove from dashboard"
        kind="danger"
        icon="trash"
        onPress={async () => {
          if (!(await confirm({ title: 'Remove this widget?', message: 'It\'s removed from this dashboard on every screen size.', confirmLabel: 'Remove widget' }))) return;
          removeWidget(widgetId);
          onClose();
        }}
      />
    </View>
  );
}
