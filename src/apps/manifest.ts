// Glass House external apps: manifest parsing and permission checks.
// Pure (no React Native imports) and unit-tested in tests/apps.test.mjs.
// The format is documented in docs/EXTERNAL_APPS.md.

export type AppMode = 'tab' | 'popup' | 'widget';

export interface AppManifest {
  manifestVersion: 1;
  id: string;
  name: string;
  description?: string;
  version: string;
  author?: string;
  /** absolute URL of an image, or a built-in Glass House icon name */
  icon?: string;
  color?: string;
  /** absolute URL of the full-page view (tab and popup) */
  entry: string;
  widget?: { url: string; sizes: [number, number][] };
  modes: AppMode[];
  permissions: {
    /** entity ids or glob patterns, e.g. "todo.chores", "sensor.washer_*" */
    entities: string[];
    /** "domain.service" or "domain.*" */
    services: string[];
    cameras: boolean;
  };
}

export interface InstalledApp {
  manifest: AppManifest;
  /** where the manifest came from (for updates) */
  source?: string;
  installedAt: string;
  /** shown as a tab in the side rail on tablets and wall displays */
  showAsTab: boolean;
}

const ID_RE = /^[a-z0-9]+(?:[.-][a-z0-9]+)+$/;
const SERVICE_RE = /^[a-z_]+\.([a-z0-9_]+|\*)$/;
const ENTITY_RE = /^[a-z_*]+\.[a-z0-9_*]+$/;
const BUILTIN_ICON_RE = /^[a-zA-Z]+$/;

function resolveUrl(u: string, base?: string): string {
  if (/^https?:\/\//i.test(u)) return u;
  if (!base) throw new Error(`"${u}" must be a full URL when the manifest is pasted`);
  return new URL(u, base).toString();
}

/** Validate a manifest and make its URLs absolute. Returns every problem found, not just the first. */
export function parseManifest(raw: unknown, baseUrl?: string): { ok: true; manifest: AppManifest } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const m = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (k: string, required = true) => {
    const v = m[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (required) errors.push(`"${k}" is required`);
    return undefined;
  };
  if (m.manifestVersion !== 1) errors.push('"manifestVersion" must be 1');
  const id = str('id');
  if (id && !ID_RE.test(id)) errors.push('"id" must be reverse-DNS style, lowercase, e.g. "com.example.chores"');
  const name = str('name');
  if (name && name.length > 40) errors.push('"name" must be 40 characters or fewer');
  const version = str('version') ?? '';
  const entryRaw = str('entry');
  const modes = Array.isArray(m.modes) ? (m.modes as unknown[]).filter((x): x is AppMode => x === 'tab' || x === 'popup' || x === 'widget') : [];
  if (!modes.length) errors.push('"modes" must list at least one of "tab", "popup", "widget"');

  let widget: AppManifest['widget'];
  const w = m.widget as { url?: unknown; sizes?: unknown } | undefined;
  if (modes.includes('widget')) {
    if (!w || typeof w.url !== 'string') errors.push('"widget.url" is required when modes include "widget"');
    const sizes = Array.isArray(w?.sizes)
      ? (w!.sizes as unknown[]).filter((s): s is [number, number] => Array.isArray(s) && s.length === 2 && s.every((n) => Number.isInteger(n) && n >= 1 && n <= 8))
      : [];
    if (w && typeof w.url === 'string') {
      try {
        widget = { url: resolveUrl(w.url, baseUrl), sizes: sizes.length ? sizes : [[2, 2]] };
      } catch (e) {
        errors.push((e as Error).message);
      }
    }
  }

  const perms = (m.permissions ?? {}) as { entities?: unknown; services?: unknown; cameras?: unknown };
  const entities = Array.isArray(perms.entities) ? (perms.entities as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  const services = Array.isArray(perms.services) ? (perms.services as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  for (const e of entities) if (!ENTITY_RE.test(e)) errors.push(`permissions.entities: "${e}" isn't an entity id or pattern`);
  for (const s of services) if (!SERVICE_RE.test(s)) errors.push(`permissions.services: "${s}" must look like "light.turn_on" or "todo.*"`);
  if (entities.includes('*.*') || entities.includes('*')) errors.push('permissions.entities: "*" (everything) isn\'t allowed; list what the app needs');
  if (services.some((s) => s.startsWith('*') || ['homeassistant.*', 'hassio.*', 'shell_command.*'].includes(s))) errors.push('permissions.services: that service is too broad');

  let entry = '';
  if (entryRaw) {
    try {
      entry = resolveUrl(entryRaw, baseUrl);
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  let icon = typeof m.icon === 'string' ? m.icon : undefined;
  if (icon && !BUILTIN_ICON_RE.test(icon)) {
    try {
      icon = resolveUrl(icon, baseUrl);
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  const color = typeof m.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(m.color) ? m.color : undefined;

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    manifest: {
      manifestVersion: 1,
      id: id!,
      name: name!,
      description: str('description', false),
      version,
      author: str('author', false),
      icon,
      color,
      entry,
      widget,
      modes,
      permissions: { entities, services, cameras: perms.cameras === true },
    },
  };
}

function glob(pattern: string, value: string): boolean {
  const re = new RegExp(`^${pattern.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[a-z0-9_]*')}$`);
  return re.test(value);
}

export function entityAllowed(m: Pick<AppManifest, 'permissions'>, entityId: string): boolean {
  return m.permissions.entities.some((p) => glob(p, entityId));
}

/**
 * A service call is allowed when the service is listed AND every targeted entity is
 * one the app may see. Calls without a target are only allowed for listed services
 * that aren't entity-wide (we refuse untargeted calls to entity domains like light.*).
 */
export function serviceAllowed(m: Pick<AppManifest, 'permissions'>, domain: string, service: string, data: Record<string, unknown> = {}): { ok: true } | { ok: false; reason: string } {
  const listed = m.permissions.services.some((s) => s === `${domain}.${service}` || s === `${domain}.*`);
  if (!listed) return { ok: false, reason: `${domain}.${service} isn't in this app's permissions` };
  const raw = data.entity_id;
  const targets = raw === undefined ? [] : Array.isArray(raw) ? raw.map(String) : [String(raw)];
  if (data.area_id !== undefined || data.device_id !== undefined) return { ok: false, reason: 'apps must target entities, not areas or devices' };
  if (targets.length === 0) return { ok: false, reason: 'service calls from apps must name the entity_id they act on' };
  const blocked = targets.find((t) => t === 'all' || !entityAllowed(m, t));
  if (blocked) return { ok: false, reason: `${blocked} isn't in this app's permissions` };
  return { ok: true };
}
