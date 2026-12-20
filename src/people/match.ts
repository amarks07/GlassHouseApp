/**
 * Who is standing at the hub? Face recognition runs in Home Assistant (Frigate face
 * recognition, Double Take, CompreFace, an image_processing entity…). Those report the
 * recognized person as a sensor state or in attributes; this pulls the names out and
 * picks the matching person. Pure — tested in tests/people.test.mjs.
 */

/** A look saved before accounts ("Themes by person"); see linkLegacyPeople in household.ts. */
export interface PersonProfile {
  id: string;
  name: string;
  /** names the recognizer may report for this person (case-insensitive); defaults to `name` */
  aliases: string[];
  theme: 'system' | 'light' | 'dark';
  backgroundId: string;
  customBackgroundUri: string | null;
  glassStyle: 'clear' | 'regular' | 'frosted' | 'tinted';
  /** their Home dashboard (layout); undefined = the household's */
  dashboardId?: string;
}

const IGNORE = new Set(['', 'unknown', 'unavailable', 'none', 'no_match', 'no match', 'idle', 'off', 'on', '0']);
const norm = (s: string) => s.trim().toLowerCase();

/** Names found in a recognizer's state + attributes. */
export function recognizedNames(state: string | undefined, attributes: Record<string, unknown> = {}): string[] {
  const out: string[] = [];
  const add = (v: unknown) => {
    if (typeof v === 'string' && !IGNORE.has(norm(v)) && !/^\d+(\.\d+)?$/.test(v.trim())) out.push(v.trim());
  };
  add(state);
  add(attributes.name);
  add(attributes.person);
  add(attributes.sub_label);
  for (const key of ['faces', 'matches', 'matched_faces', 'people']) {
    const list = attributes[key];
    if (Array.isArray(list)) for (const f of list) add(typeof f === 'string' ? f : (f as { name?: unknown } | null)?.name);
  }
  return [...new Set(out)];
}

export function matchProfile<P extends { name: string; aliases: string[] }>(profiles: P[], names: string[]): P | null {
  const wanted = new Set(names.map(norm));
  return profiles.find((p) => [p.name, ...p.aliases].some((a) => a.trim() && wanted.has(norm(a)))) ?? null;
}
