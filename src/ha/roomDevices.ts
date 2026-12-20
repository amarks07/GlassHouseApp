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
