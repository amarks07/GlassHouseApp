import { BUTTON_LIST_DOMAINS, ButtonListTile } from './ButtonListTile';
import { LightFadersTile } from './LightFadersTile';
import type { ComponentType } from 'react';

import type { HassEntity } from 'home-assistant-js-websocket';

import type { IconName } from '@/components/Icon';
import { isOutlet } from '@/ha/roomDevices';
import type { WidgetType } from '@/state/dashboards';
import { CameraTile } from './CameraTile';
import { AppTile, ClimateTile, EntityTile, ScenesTile, WeatherTile } from './InfoTiles';
import { ExternalAppTile } from './ExternalAppTile';
import { GroupTile } from './GroupTile';
import { LightGroupTile } from './LightGroupTile';
import { LightTile } from './LightTile';
import { OutletTile } from './OutletTile';
import { CoverTile, LockTile } from './SecurityTiles';
import type { WidgetProps } from './TileShell';

export interface WidgetMeta {
  type: WidgetType;
  label: string;
  description: string;
  /** a sentence or two shown under the title once you've picked this type */
  details?: string;
  /** kept for tiles already on a dashboard, but no longer offered when adding (merged into another type) */
  hidden?: boolean;
  icon: IconName;
  component: ComponentType<WidgetProps>;
  defaultSize: { w: number; h: number };
  /** entity domains offered in the picker; empty = no entity (app tile) */
  domains: string[];
  /** narrows the picker within `domains` (e.g. only the switches that are outlets) */
  match?: (e: HassEntity) => boolean;
  /** pick several entities instead of one */
  multi?: boolean;
  /** configured with its own editor (widget groups) instead of an entity picker */
  custom?: boolean;
  /** size presets offered in tile settings */
  sizes: [number, number][];
}

const common: [number, number][] = [[1, 1], [2, 1], [2, 2], [4, 2], [2, 4], [3, 2], [2, 3], [4, 3]];

export const WIDGETS: Record<WidgetType, WidgetMeta> = {
  camera: { type: 'camera', label: 'Camera', description: 'Live / snapshot', details: 'A live or regularly refreshed picture from one camera. Tap it to open the camera full screen.', icon: 'cam', component: CameraTile, defaultSize: { w: 2, h: 2 }, domains: ['camera'], sizes: [[2, 1], [2, 2], [3, 2], [4, 2], [4, 3], [6, 4]] },
  light: { type: 'light', label: 'Light', description: 'On/off, brightness, color', details: 'One light with on/off and brightness. Tap to switch it, press and hold for color and color temperature.', icon: 'bulb', component: LightTile, defaultSize: { w: 2, h: 2 }, domains: ['light'], sizes: common },
  lightGroup: { type: 'lightGroup', hidden: true, label: 'Light list', description: 'Several lights, each controllable', details: 'A compact list of several lights, each with its own switch. Press and hold for full controls.', icon: 'lamp', component: LightGroupTile, defaultSize: { w: 2, h: 2 }, domains: ['light'], multi: true, sizes: [[1, 1], [2, 2], [2, 3], [2, 4], [3, 3], [4, 2]] },
  lightFaders: { type: 'lightFaders', label: 'Light sliders', description: 'A group of lights with vertical sliders', details: "Several lights side by side, each with a tall brightness slider and its own switch — like the Rooms tab. Tap a light to switch it, press and hold for color.", icon: 'lightSliders', component: LightFadersTile, defaultSize: { w: 4, h: 3 }, domains: ['light'], multi: true, sizes: [[2, 2], [3, 2], [4, 2], [2, 3], [3, 3], [4, 3], [6, 3]] },
  buttonList: { type: 'buttonList', label: 'Widget list', description: 'Locks, doors, lights, switches and scenes in a list', details: 'A vertical list, like the locks on the Security tab: each row shows a device’s name and state with its button on the right. Tap a row to lock or unlock, open or close, switch or run it; press and hold for its details. Outlets show their power use. Anything that needs a look (unlocked, open) is highlighted.', icon: 'widgetList', component: ButtonListTile, defaultSize: { w: 2, h: 3 }, domains: BUTTON_LIST_DOMAINS, multi: true, sizes: [[2, 2], [2, 3], [2, 4], [3, 3], [4, 2], [4, 3]] },
  outlet: { type: 'outlet', label: 'Outlet', description: 'Smart plug on/off and power use', details: 'One smart plug or outlet. Tap to switch it on or off, press and hold for its details and schedules. Shows how much power it’s using when the plug reports it.', icon: 'plug', component: OutletTile, defaultSize: { w: 2, h: 1 }, domains: ['switch'], match: (e) => isOutlet(e.entity_id, e.attributes), sizes: [[1, 1], [2, 1], [2, 2]] },
  lock: { type: 'lock', label: 'Lock', description: 'Lock / unlock', details: 'One lock. Tap to lock or unlock, press and hold for its details.', icon: 'lock', component: LockTile, defaultSize: { w: 2, h: 1 }, domains: ['lock'], sizes: [[1, 1], [2, 1], [2, 2]] },
  cover: { type: 'cover', label: 'Garage / cover', description: 'Open / close', details: 'A garage door, gate or blind. Tap to open or close it, press and hold for its details.', icon: 'garage', component: CoverTile, defaultSize: { w: 2, h: 1 }, domains: ['cover'], sizes: [[1, 1], [2, 1], [2, 2]] },
  climate: { type: 'climate', label: 'Climate', description: 'Setpoint and mode', details: 'A thermostat: temperature, heating and cooling mode and fan. Tap for the full controls and schedule.', icon: 'thermo', component: ClimateTile, defaultSize: { w: 2, h: 2 }, domains: ['climate'], sizes: [[1, 1], [2, 1], [2, 2], [2, 3], [4, 2], [4, 3]] },
  weather: { type: 'weather', label: 'Weather + clock', description: 'Time, conditions, hourly & weekly forecast', details: "The time, today's conditions and an optional hourly or weekly forecast.", icon: 'cloudSun', component: WeatherTile, defaultSize: { w: 2, h: 2 }, domains: ['weather'], sizes: [[1, 1], [2, 1], [4, 1], [2, 2], [2, 3], [2, 4], [4, 2], [4, 3]] },
  scenes: { type: 'scenes', hidden: true, label: 'Scenes', description: 'Run scenes', details: 'Buttons that run your Home Assistant scenes and scripts.', icon: 'film', component: ScenesTile, defaultSize: { w: 2, h: 2 }, domains: ['scene', 'script'], multi: true, sizes: [[2, 1], [2, 2], [4, 1], [4, 2]] },
  group: { type: 'group', label: 'Widget group', description: 'A tile of your own buttons and scenes', details: 'A tile of buttons you choose — run scenes and scripts, switch devices, lock doors or open a camera or panel. Each button can have its own label, icon and color.', icon: 'widgetGroup', component: GroupTile, defaultSize: { w: 2, h: 2 }, domains: [], custom: true, sizes: [[1, 1], [2, 1], [2, 2], [4, 1], [4, 2], [2, 3], [4, 3]] },
  externalApp: { type: 'externalApp', label: 'App widget', description: 'A widget from an installed app', details: "A widget provided by an app you've added in Settings → Apps.", icon: 'puzzle', component: ExternalAppTile, defaultSize: { w: 2, h: 2 }, domains: [], sizes: [[2, 1], [2, 2], [4, 2], [3, 2], [2, 3], [4, 3]] },
  app: { type: 'app', label: 'Panel / app', description: 'HA panel or add-on in a window', details: 'Opens a Home Assistant panel, add-on or web page in a window.', icon: 'external', component: AppTile, defaultSize: { w: 1, h: 1 }, domains: [], sizes: [[1, 1], [2, 1], [2, 2]] },
  entity: { type: 'entity', label: 'Entity', description: 'Any switch, fan or sensor', details: 'Any single switch, fan, sensor or automation, shown with its state. Tap to switch it, press and hold for its details.', icon: 'grid', component: EntityTile, defaultSize: { w: 1, h: 1 }, domains: ['switch', 'input_boolean', 'fan', 'sensor', 'binary_sensor', 'automation'], sizes: [[1, 1], [2, 1], [2, 2]] },
};

/** what the Add widget screen offers: groups first, then single devices */
const ORDER: string[] = ['group', 'buttonList', 'lightFaders', 'light', 'camera', 'weather', 'climate', 'lock', 'cover', 'entity', 'app', 'externalApp'];
export const WIDGET_LIST = Object.values(WIDGETS)
  .filter((w) => !w.hidden)
  .sort((a, b) => (ORDER.indexOf(a.type) + 100) % 100 - (ORDER.indexOf(b.type) + 100) % 100);
