/**
 * Entities that belong to a device's settings rather than the room: a camera's or switch's
 * status LED, indicator lights, IR lights. Home Assistant marks these "config" or
 * "diagnostic" (and its own area cards leave them out); the name check catches integrations
 * that don't. Pure; tested in tests/accessory.test.mjs.
 */
export function isAccessoryEntity(entityId: string, category: string | null | undefined, name?: string): boolean {
  if (category === 'config' || category === 'diagnostic' || category === 'hidden') return true;
  const words = ` ${`${entityId} ${name ?? ''}`.toLowerCase().split(/[^a-z0-9]+/).join(' ')} `;
  return / status ?(led|light) | indicator (led|light) | led indicator | infra ?red | ir lights? /.test(words);
}
