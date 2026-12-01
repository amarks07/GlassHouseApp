import { useEffect, useState } from 'react';

import type { IconName } from '@/components/Icon';
import { useHass } from '@/ha/HomeAssistantProvider';

/** A Home Assistant sidebar entry (dashboards, Energy, Map, add-ons like Frigate or Node-RED…). */
export interface HaPanel {
  urlPath: string;
  title: string;
  icon?: string;
  component: string;
}

// Home Assistant sends translation keys for its built-in panels
const BUILTIN_TITLES: Record<string, string> = {
  energy: 'Energy',
  map: 'Map',
  logbook: 'Logbook',
  history: 'History',
  media_browser: 'Media',
  todo: 'To-do lists',
  calendar: 'Calendar',
  config: 'Settings',
  developer_tools: 'Developer tools',
  hacs: 'HACS',
  states: 'Overview',
};

/** Best-effort mapping from Material Design Icons (mdi:…) to Glass House icons. */
export function iconForMdi(mdi?: string): IconName {
  const n = (mdi ?? '').replace(/^(mdi|hass):/, '');
  if (/cctv|video|camera|cam/.test(n)) return 'cam';
  if (/lightning|flash|energy|solar/.test(n)) return 'zap';
  if (/robot|sitemap|graph|flow|nodejs|code/.test(n)) return 'flow';
  if (/^map|map-|marker|tooltip-account|pin/.test(n)) return 'pin';
  if (/calendar/.test(n)) return 'calendar';
  if (/chart|history|clock|timeline/.test(n)) return 'clock';
  if (/format-list|check|clipboard|todo/.test(n)) return 'tabs';
  if (/play|music|movie|television|media/.test(n)) return 'play';
  if (/cog|wrench|hammer/.test(n)) return 'settings';
  if (/view-dashboard|home|monitor-dashboard/.test(n)) return 'home';
  if (/shield|security|alarm/.test(n)) return 'shield';
  return 'external';
}

const DEMO: HaPanel[] = [
  { urlPath: 'lovelace', title: 'Overview', icon: 'mdi:view-dashboard', component: 'lovelace' },
  { urlPath: 'energy', title: 'Energy', icon: 'mdi:lightning-bolt', component: 'energy' },
  { urlPath: 'map', title: 'Map', icon: 'mdi:tooltip-account', component: 'map' },
  { urlPath: 'history', title: 'History', icon: 'mdi:chart-box', component: 'history' },
  { urlPath: 'frigate', title: 'Frigate', icon: 'mdi:cctv', component: 'iframe' },
  { urlPath: 'a0d7b954_nodered', title: 'Node-RED', icon: 'mdi:sitemap', component: 'custom' },
];

type RawPanel = { component_name: string; icon: string | null; title: string | null; url_path: string; require_admin?: boolean };

/** The panels in your Home Assistant sidebar. */
export function useHaPanels(): { panels: HaPanel[]; loading: boolean } {
  const { status, sendMessage } = useHass();
  const [state, setState] = useState<{ for: string; panels: HaPanel[] }>({ for: '', panels: [] });
  useEffect(() => {
    let alive = true;
    if (status === 'demo') {
      Promise.resolve().then(() => alive && setState({ for: status, panels: DEMO }));
    } else if (status === 'connected') {
      sendMessage<Record<string, RawPanel>>({ type: 'get_panels' })
        .then((res) => {
          const panels = Object.values(res)
            .filter((p) => p.title && p.url_path !== 'profile')
            .map((p) => ({ urlPath: p.url_path, title: BUILTIN_TITLES[p.title!] ?? p.title!, icon: p.icon ?? undefined, component: p.component_name }))
            .sort((a, b) => a.title.localeCompare(b.title));
          if (alive) setState({ for: status, panels });
        })
        .catch(() => alive && setState({ for: status, panels: [] }));
    }
    return () => {
      alive = false;
    };
  }, [status, sendMessage]);
  return { panels: state.panels, loading: state.for !== status };
}
