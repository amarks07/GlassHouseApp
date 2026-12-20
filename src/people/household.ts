/**
 * The household model: the whole app (settings, dashboards, schedules…) is shared by everyone
 * in the home, and each Home Assistant account keeps only its own look, touch preferences and
 * Home dashboard. Pure, covered by tests/household.test.js.
 */
import type { Settings } from '@/state/settings';
import { stableJson } from '@/account/profile';
import type { PersonProfile } from './match';

/** Settings each person keeps for themselves; everything else belongs to the home. */
export const PERSONAL_KEYS = [
  'theme',
  'backgroundId',
  'customBackgroundUri',
  'backgroundBlur',
  'backgroundDim',
  'glassStyle',
  'minimizedGlass',
  'reduceTransparency',
  'haptics',
  'longPressToEdit',
  'swipeDashboards',
] as const satisfies readonly (keyof Settings)[];

export type PersonalKey = (typeof PERSONAL_KEYS)[number];

/** One person's own settings, keyed by their Home Assistant user id in `settings.people`. */
export type PersonalSettings = Partial<Pick<Settings, PersonalKey>> & {
  /** their Home Assistant name, kept so the hub can list them while offline */
  name?: string;
  /** other names the face recognizer may report for them */
  aliases?: string[];
  /** their Home dashboard; undefined = the household's */
  dashboardId?: string;
};

const personal = new Set<string>(PERSONAL_KEYS);
export const isPersonalKey = (k: string): k is PersonalKey => personal.has(k);

/**
 * The settings as one person sees them: their own values over the household's. A picture
 * background is a file on one device, so another device only shows it if it has it too.
 */
export function personalView(raw: Settings, id: string | null): Settings {
  const mine = id ? raw.people?.[id] : undefined;
  if (!mine) return raw;
  const out = { ...raw } as Record<string, unknown>;
  for (const k of PERSONAL_KEYS) {
    if (mine[k] === undefined) continue;
    if (k === 'customBackgroundUri') {
      const uri = mine.customBackgroundUri;
      out[k] = uri && raw.customBackgrounds.includes(uri) ? uri : null;
    } else out[k] = mine[k];
  }
  return out as unknown as Settings;
}

/** A change made while `id` is the active person: their own settings go to their entry. */
export function routePatch(raw: Settings, id: string | null, patch: Partial<Settings>): Settings {
  if (!id) return { ...raw, ...patch };
  const mine: Record<string, unknown> = {};
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) (isPersonalKey(k) ? mine : rest)[k] = v;
  if (!Object.keys(mine).length) return { ...raw, ...rest };
  const people = { ...raw.people, [id]: { ...raw.people?.[id], ...mine } };
  return { ...raw, ...rest, people };
}

/** What a person starts with the first time they sign in: the look they see right now. */
export function personalSnapshot(s: Settings): PersonalSettings {
  const out: Record<string, unknown> = {};
  for (const k of PERSONAL_KEYS) out[k] = s[k];
  return out as PersonalSettings;
}

export interface HouseholdPerson {
  /** Home Assistant user id */
  id: string;
  name: string;
  picture: string | null;
  aliases: string[];
}

type EntityLike = { entity_id: string; attributes: Record<string, unknown> };

/**
 * Everyone in the home with a Home Assistant account: Home Assistant's people (person.* with a
 * user), and anyone who has signed in to Haus Marks. Sorted by name.
 */
export function householdPeople(entities: Record<string, EntityLike>, people: Settings['people']): HouseholdPerson[] {
  const out = new Map<string, HouseholdPerson>();
  for (const e of Object.values(entities)) {
    if (!e.entity_id.startsWith('person.')) continue;
    const id = e.attributes.user_id;
    if (typeof id !== 'string' || !id) continue;
    const name = String(e.attributes.friendly_name ?? e.entity_id.slice(7));
    const picture = typeof e.attributes.entity_picture === 'string' ? e.attributes.entity_picture : null;
    out.set(id, { id, name, picture, aliases: people?.[id]?.aliases ?? [] });
  }
  for (const [id, p] of Object.entries(people ?? {})) {
    if (!out.has(id) && p.name) out.set(id, { id, name: p.name, picture: null, aliases: p.aliases ?? [] });
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Looks saved before accounts ("Themes by person") move to the Home Assistant account with the
 * same name. Anything left over stays for the People settings to link by hand.
 */
export function linkLegacyPeople(
  legacy: PersonProfile[],
  accounts: HouseholdPerson[],
  people: Settings['people'],
): { people: Settings['people']; legacy: PersonProfile[] } | null {
  if (!legacy.length) return null;
  const norm = (s: string) => s.trim().toLowerCase();
  const next = { ...people };
  const left: PersonProfile[] = [];
  for (const old of legacy) {
    const names = [old.name, ...old.aliases].filter((n) => n.trim()).map(norm);
    const who = accounts.find((a) => names.includes(norm(a.name)));
    if (!who) {
      left.push(old);
      continue;
    }
    next[who.id] = { ...legacyLook(old), ...next[who.id], aliases: [...new Set([...(next[who.id]?.aliases ?? []), ...old.aliases])] };
  }
  if (left.length === legacy.length) return null;
  return { people: next, legacy: left };
}

/** The parts of an old "Themes by person" profile that carry over. */
export function legacyLook(old: PersonProfile): PersonalSettings {
  return {
    theme: old.theme,
    backgroundId: old.backgroundId,
    customBackgroundUri: old.customBackgroundUri,
    glassStyle: old.glassStyle,
    aliases: old.aliases,
    ...(old.dashboardId ? { dashboardId: old.dashboardId } : {}),
  };
}

/**
 * Two devices saving the home at once: start from what's saved now, and take this device's
 * value only for what it changed since it last read the home. `people` and dashboards merge per
 * person and per dashboard, so two people changing their own look never undo each other.
 */
export function mergeShared(base: Record<string, unknown>, local: Record<string, unknown>, remote: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...remote };
  const same = (a: unknown, b: unknown) => stableJson(a) === stableJson(b);
  for (const k of new Set([...Object.keys(local), ...Object.keys(base)])) {
    if (k === 'people') {
      out.people = mergeById((base.people ?? {}) as Record<string, unknown>, (local.people ?? {}) as Record<string, unknown>, (remote.people ?? {}) as Record<string, unknown>);
      continue;
    }
    if (!same(local[k], base[k])) {
      if (local[k] === undefined) delete out[k];
      else out[k] = local[k];
    }
  }
  return out;
}

function mergeById(base: Record<string, unknown>, local: Record<string, unknown>, remote: Record<string, unknown>) {
  const out = { ...remote };
  const same = (a: unknown, b: unknown) => stableJson(a) === stableJson(b);
  for (const id of new Set([...Object.keys(local), ...Object.keys(base)])) {
    if (same(local[id], base[id])) continue;
    if (local[id] === undefined) delete out[id];
    else out[id] = local[id];
  }
  return out;
}

type DashLike = { id: string };
/** Dashboards merged the same way, one dashboard at a time; which one is open stays per device. */
export function mergeDashboards<D extends DashLike>(base: D[], local: D[], remote: D[]): D[] {
  const byId = (l: D[]) => Object.fromEntries(l.map((d) => [d.id, d]));
  const merged = mergeById(byId(base), byId(local), byId(remote)) as Record<string, D>;
  // keep the remote order, then anything new from here
  const order = [...remote.map((d) => d.id), ...local.map((d) => d.id)];
  return [...new Set(order)].filter((id) => merged[id]).map((id) => merged[id]);
}
