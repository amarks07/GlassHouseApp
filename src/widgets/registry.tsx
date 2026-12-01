import type { ComponentType } from 'react';

import type { IconName } from '@/components/Icon';
import type { WidgetType } from '@/state/dashboards';
import { CameraTile } from './CameraTile';
import { AppTile, ClimateTile, EntityTile, ScenesTile, WeatherTile } from './InfoTiles';
import { ExternalAppTile } from './ExternalAppTile';
import { GroupTile } from './GroupTile';
import { LightGroupTile } from './LightGroupTile';
import { LightTile } from './LightTile';
import { CoverTile, LockTile } from './SecurityTiles';
import type { WidgetProps } from './TileShell';

export interface WidgetMeta {
  type: WidgetType;
  label: string;
  description: string;
  icon: IconName;
  component: ComponentType<WidgetProps>;
  defaultSize: { w: number; h: number };
  /** entity domains offered in the picker; empty = no entity (app tile) */
  domains: string[];
  /** pick several entities instead of one */
  multi?: boolean;
  /** configured with its own editor (widget groups) instead of an entity picker */
  custom?: boolean;
  /** size presets offered in tile settings */
  sizes: [number, number][];
}

const common: [number, number][] = [[1, 1], [2, 1], [2, 2], [4, 2], [2, 4], [3, 2], [2, 3], [4, 3]];

export const WIDGETS: Record<WidgetType, WidgetMeta> = {
  camera: { type: 'camera', label: 'Camera', description: 'Live / snapshot', icon: 'cam', component: CameraTile, defaultSize: { w: 2, h: 2 }, domains: ['camera'], sizes: [[2, 1], [2, 2], [3, 2], [4, 2], [4, 3], [6, 4]] },
  light: { type: 'light', label: 'Light', description: 'On/off, brightness, color', icon: 'bulb', component: LightTile, defaultSize: { w: 2, h: 2 }, domains: ['light'], sizes: common },
  lightGroup: { type: 'lightGroup', label: 'Light list', description: 'Several lights, each controllable', icon: 'lamp', component: LightGroupTile, defaultSize: { w: 2, h: 2 }, domains: ['light'], multi: true, sizes: [[1, 1], [2, 2], [2, 3], [2, 4], [3, 3], [4, 2]] },
  lock: { type: 'lock', label: 'Lock', description: 'Lock / unlock', icon: 'lock', component: LockTile, defaultSize: { w: 2, h: 1 }, domains: ['lock'], sizes: [[1, 1], [2, 1], [2, 2]] },
  cover: { type: 'cover', label: 'Garage / cover', description: 'Open / close', icon: 'garage', component: CoverTile, defaultSize: { w: 2, h: 1 }, domains: ['cover'], sizes: [[1, 1], [2, 1], [2, 2]] },
  climate: { type: 'climate', label: 'Climate', description: 'Setpoint and mode', icon: 'thermo', component: ClimateTile, defaultSize: { w: 2, h: 2 }, domains: ['climate'], sizes: [[1, 1], [2, 1], [2, 2], [2, 3], [4, 2], [4, 3]] },
  weather: { type: 'weather', label: 'Weather + clock', description: 'Time, conditions, hourly & weekly forecast', icon: 'cloudSun', component: WeatherTile, defaultSize: { w: 2, h: 2 }, domains: ['weather'], sizes: [[1, 1], [2, 1], [4, 1], [2, 2], [2, 3], [2, 4], [4, 2], [4, 3]] },
  scenes: { type: 'scenes', label: 'Scenes', description: 'Run scenes', icon: 'film', component: ScenesTile, defaultSize: { w: 2, h: 2 }, domains: ['scene', 'script'], multi: true, sizes: [[2, 1], [2, 2], [4, 1], [4, 2]] },
  group: { type: 'group', label: 'Button group', description: 'Your own buttons, like Scenes', icon: 'grid', component: GroupTile, defaultSize: { w: 2, h: 2 }, domains: [], custom: true, sizes: [[1, 1], [2, 1], [2, 2], [4, 1], [4, 2], [2, 3], [4, 3]] },
  externalApp: { type: 'externalApp', label: 'App widget', description: 'A widget from an installed app', icon: 'puzzle', component: ExternalAppTile, defaultSize: { w: 2, h: 2 }, domains: [], sizes: [[2, 1], [2, 2], [4, 2], [3, 2], [2, 3], [4, 3]] },
  app: { type: 'app', label: 'Panel / app', description: 'HA panel or add-on in a window', icon: 'external', component: AppTile, defaultSize: { w: 1, h: 1 }, domains: [], sizes: [[1, 1], [2, 1], [2, 2]] },
  entity: { type: 'entity', label: 'Entity', description: 'Any switch, fan or sensor', icon: 'grid', component: EntityTile, defaultSize: { w: 1, h: 1 }, domains: ['switch', 'input_boolean', 'fan', 'sensor', 'binary_sensor', 'automation'], sizes: [[1, 1], [2, 1], [2, 2]] },
};

export const WIDGET_LIST = Object.values(WIDGETS);
