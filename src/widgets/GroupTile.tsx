import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Spinner, T, useHaptic } from '@/components/controls';
import { HOLD_MS } from '@/components/holdAction';
import { Icon, iconNames, type IconName } from '@/components/Icon';
import { LastRowSpacers } from '@/components/LastRowSpacers';
import { domainOf, nameOf } from '@/ha/format';
import { useEntity, useHass, useIsPending } from '@/ha/HomeAssistantProvider';
import { openDeviceMenu, useSheets } from '@/sheets/context';
import type { GroupButton } from '@/state/dashboards';
import { usePalette } from '@/state/theme';
import { colors } from '@/theme';
import { buttonCommand, buttonIsOn, isMoving, textOn } from './groupActions';
import { LockBadge, lockLabel } from './LockButton';
import { TileShell, type WidgetProps } from './TileShell';
import { useDeviceControl } from './useDeviceControl';

/** A sensible icon for an entity when the button doesn't set one. */
export function defaultButtonIcon(b: Pick<GroupButton, 'action' | 'entityId' | 'icon'>, state?: string): IconName {
  if (b.icon && (iconNames as string[]).includes(b.icon)) return b.icon as IconName;
  if (b.action === 'panel') return 'external';
  if (b.action === 'service' && !b.entityId) return 'zap';
  switch (domainOf(b.entityId ?? '')) {
    case 'light':
      return 'bulb';
    case 'fan':
      return 'fan';
    case 'scene':
      return 'film';
    case 'script':
    case 'automation':
      return 'flow';
    case 'lock':
      return state === 'unlocked' ? 'unlock' : 'lock';
    case 'cover':
      return 'garage';
    case 'media_player':
      return 'tv';
    case 'climate':
      return 'thermo';
    case 'vacuum':
      return 'robot';
    default:
      return 'power';
  }
}

/** A lock in a group: name and state on the left, the lock itself as a round button on the right. */
function GroupLockView({ button, width }: { button: GroupButton; width: string }) {
  const entity = useEntity(button.entityId);
  const pending = useIsPending(button.entityId);
  const p = usePalette();
  const label = button.label?.trim() || nameOf(entity, button.entityId ?? '');
  const action = useDeviceControl(button.entityId, label);
  // the whole cell is the lock button, like the lock tile
  return (
    <Pressable
      onPress={action.press}
      onLongPress={action.hold}
      delayLongPress={HOLD_MS}
      disabled={!entity}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${entity ? lockLabel(entity.state, pending).toLowerCase() : 'not found'}`}
      accessibilityHint={entity?.state === 'locked' ? 'Double tap to unlock' : 'Double tap to lock'}
      style={({ pressed }) => ({
        width: width as `${number}%`,
        flexGrow: 1,
        minHeight: 44,
        borderRadius: 16,
        padding: 8,
        paddingLeft: 10,
        justifyContent: 'space-between',
        backgroundColor: pressed ? p.surfaceStrong : p.surface,
        opacity: entity ? 1 : 0.45,
      })}>
      {/* the lock button takes the icon's place, on the right */}
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        {button.entityId && entity && <LockBadge entityId={button.entityId} size={34} />}
      </View>
      <View>
        <T v="label" numberOfLines={1}>{label}</T>
        <T v="caption" numberOfLines={1}>{entity ? lockLabel(entity.state, pending) : 'Not found'}</T>
      </View>
    </Pressable>
  );
}

function GroupButtonView({ button, width, widgetId }: { button: GroupButton; width: string; widgetId: string }) {
  if (button.action === 'entity' && button.entityId?.startsWith('lock.')) return <GroupLockView button={button} width={width} />;
  return <GroupActionButton button={button} width={width} widgetId={widgetId} />;
}

function GroupActionButton({ button, width, widgetId }: { button: GroupButton; width: string; widgetId: string }) {
  const entity = useEntity(button.entityId);
  const pending = useIsPending(button.entityId);
  const { callService } = useHass();
  const sheets = useSheets();
  const haptic = useHaptic();
  const p = usePalette();
  const [running, setRunning] = useState(false);

  const state = entity?.state;
  const on = buttonIsOn(button.entityId, state);
  const missing = !!button.entityId && !entity && button.action === 'entity';
  const label = button.label?.trim() || (button.entityId ? nameOf(entity, button.entityId) : button.action === 'panel' ? 'Open' : 'Button');
  const fill = on ? (button.color ?? p.selected) : p.surface;
  const fg = on ? (button.color ? textOn(button.color) : p.onSelected) : p.text;

  const run = () => {
    if (button.action === 'panel') {
      haptic('light');
      sheets.open({ kind: 'panel', title: label, path: button.path ?? '/', color: button.color, icon: button.icon });
      return;
    }
    // a door on its way finishes first, so a double tap can't send it straight back
    if (button.action === 'entity' && button.entityId?.startsWith('cover.') && (pending || isMoving(state))) return;
    const cmd = buttonCommand(button, state);
    if (!cmd) return;
    haptic('medium');
    setRunning(true);
    callService(cmd.domain, cmd.service, cmd.data).finally(() => setTimeout(() => setRunning(false), 300));
  };

  // a device's details, or the widget's settings for buttons that aren't about one device
  const openDetails = () => {
    haptic('medium');
    if (button.entityId && button.action !== 'panel') openDeviceMenu(sheets, button.entityId, label);
    else sheets.open({ kind: 'tileSettings', widgetId });
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={missing}
      onPress={run}
      onLongPress={openDetails}
      delayLongPress={HOLD_MS}
      style={({ pressed }) => ({
        width: width as `${number}%`,
        flexGrow: 1,
        minHeight: 44,
        borderRadius: 16,
        padding: 10,
        justifyContent: 'space-between',
        backgroundColor: fill,
        opacity: missing ? 0.45 : pressed ? 0.75 : 1,
      })}>
      {running || pending ? (
        <Spinner color={fg} />
      ) : (
        <Icon name={defaultButtonIcon(button, state)} size={18} color={on ? fg : button.color ?? p.icon} />
      )}
      <T v="label" numberOfLines={1} style={{ color: fg }}>
        {missing ? 'Not found' : label}
      </T>
    </Pressable>
  );
}

/** A Scenes-style tile with buttons you choose: toggles, scenes, scripts, services or panels. */
export function GroupTile({ config, w, h, editing }: WidgetProps) {
  const id = config.id;
  const sheets = useSheets();
  const openSettings = () => sheets.open({ kind: 'tileSettings', widgetId: id });
  const buttons = config.buttons ?? [];
  const cols = w >= 4 ? 4 : w >= 2 ? 2 : 1;
  const showTitle = h >= 2 && !!config.title;
  const capacity = cols * Math.max(1, h);
  const visible = buttons.slice(0, capacity);
  const hidden = buttons.length - visible.length;
  // one row of buttons shares the full width; with more rows, every button is as wide as the first row's
  const perRow = Math.max(1, Math.min(cols, visible.length));
  const width = `${100 / perRow - 3}%` as const;

  if (buttons.length === 0) {
    return (
      <TileShell editing={editing} onPress={openSettings} onLongPress={openSettings} accessibilityLabel="Add buttons">
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Icon name="plus" size={22} />
          <T v="label">{config.title ?? 'Button group'}</T>
          <T v="caption">Tap to add buttons</T>
        </View>
      </TileShell>
    );
  }

  return (
    <TileShell editing={editing} onLongPress={openSettings} longPressLabel="Open widget settings">
      {showTitle && (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
          <T v="body" style={{ flex: 1 }} numberOfLines={1}>
            {config.title}
          </T>
          {hidden > 0 && <T v="caption">+{hidden} more</T>}
        </View>
      )}
      {/* rows stretch to fill the tile, so a few buttons in a big tile become big buttons */}
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'stretch', gap: 8 }}>
        {visible.map((b) => (
          <GroupButtonView key={b.id} button={b} widgetId={id} width={width} />
        ))}
        <LastRowSpacers count={visible.length} columns={perRow} style={{ width, flexGrow: 1 }} />
      </View>
      {!showTitle && hidden > 0 && (
        <View style={{ position: 'absolute', right: 10, top: 6, backgroundColor: colors.blue, borderRadius: 8, paddingHorizontal: 6 }}>
          <T v="caption" style={{ color: '#fff' }}>+{hidden}</T>
        </View>
      )}
    </TileShell>
  );
}
