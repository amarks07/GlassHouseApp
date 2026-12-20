/**
 * Which devices a room shows, by kind. Pure (no React); tested in tests/roomDevices.test.js.
 */

type Attrs = { device_class?: unknown; friendly_name?: unknown } | undefined;

const domain = (id: string) => id.slice(0, id.indexOf('.'));
const words = (id: string, attrs: Attrs) => `${id} ${typeof attrs?.friendly_name === 'string' ? attrs.friendly_name : ''}`.toLowerCase();

/** A smart plug or outlet: a switch Home Assistant calls an outlet, or one named like a plug. */
export function isOutlet(entityId: string, attrs: Attrs): boolean {
  if (domain(entityId) !== 'switch') return false;
  if (attrs?.device_class === 'outlet') return true;
  return /plug|outlet|socket/.test(words(entityId, attrs));
}

/** A garage door or gate (rather than a blind, shade or awning). */
export function isGarageDoor(entityId: string, attrs: Attrs): boolean {
  if (domain(entityId) !== 'cover') return false;
  const dc = attrs?.device_class;
  if (dc === 'garage' || dc === 'gate') return true;
  if (typeof dc === 'string' && dc) return false;
  return /garage|gate/.test(words(entityId, attrs));
}

export const isOpenCover = (state: string) => state === 'open' || state === 'opening';

interface Counts {
  lights: number;
  lightsOn: number;
  garageDoors: number;
  garageOpen: number;
  outlets: number;
  outletsOn: number;
  devices: number;
}

/** The one-line summary under a room's name, e.g. "2 of 4 lights on · Garage open". */
export function roomSummary(c: Counts): string {
  const parts: string[] = [];
  if (c.lights) parts.push(`${c.lightsOn} of ${c.lights} lights on`);
  else if (c.outlets) parts.push(`${c.outletsOn} of ${c.outlets} ${c.outlets === 1 ? 'outlet' : 'outlets'} on`);
  if (c.garageOpen) parts.push(c.garageDoors === 1 ? 'Garage open' : `${c.garageOpen} of ${c.garageDoors} garage doors open`);
  else if (c.garageDoors && !c.lights) parts.push(c.garageDoors === 1 ? 'Garage closed' : 'Garage doors closed');
  if (!parts.length) parts.push(`${c.devices} ${c.devices === 1 ? 'device' : 'devices'}`);
  return parts.join(' · ');
}

/** A plug's own power sensor: a sensor on the same device that reports power (watts). */
export function powerSensorFor(entityId: string, entityDevice: Record<string, string>, deviceClassOf: (id: string) => unknown): string | undefined {
  const device = entityDevice[entityId];
  if (!device) return undefined;
  return Object.keys(entityDevice).find((s) => s.startsWith('sensor.') && entityDevice[s] === device && deviceClassOf(s) === 'power');
}

/** " · 45 W" for an outlet that's on and reports its draw, else "". */
export function wattsText(on: boolean, power: { state: string; attributes: { unit_of_measurement?: unknown } } | undefined): string {
  if (!on || !power || power.state === '' || Number.isNaN(Number(power.state))) return '';
  return ` · ${Math.round(Number(power.state))} ${String(power.attributes.unit_of_measurement ?? 'W')}`;
}
