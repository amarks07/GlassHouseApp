/**
 * A camera's spotlight: the Reolink integration's "Floodlight" light (other integrations
 * call it spotlight / flood light), found on the same device as the camera or, without
 * device info, by the camera's name. Pure; tested in tests/spotlight.test.mjs.
 */
type Ent = { entity_id: string; state: string; attributes: { friendly_name?: string } };

const LIGHT_WORDS = / (flood ?light|spot ?light|floodlights|spotlights) /;
const CAMERA_SUFFIX = /_(fluent|clear|snapshots?|snapshots_(fluent|clear)|sub|main|ext|high|low|balanced)$/;

function words(e: Ent): string {
  return ` ${`${e.entity_id} ${e.attributes.friendly_name ?? ''}`.toLowerCase().split(/[^a-z0-9]+/).join(' ')} `;
}

/** "camera.front_door_snapshots_fluent" → "front_door" */
export function cameraStem(cameraId: string): string {
  let s = cameraId.split('.')[1] ?? cameraId;
  for (let i = 0; i < 3 && CAMERA_SUFFIX.test(s); i++) s = s.replace(CAMERA_SUFFIX, '');
  return s;
}

export function isSpotlight(e: Ent): boolean {
  const domain = e.entity_id.split('.')[0];
  return (domain === 'light' || domain === 'switch') && LIGHT_WORDS.test(words(e)) && !/ status /.test(words(e));
}

export function findSpotlight(cameraId: string, entities: Record<string, Ent | undefined>, entityDevice: Record<string, string>): string | null {
  const all = Object.values(entities).filter((e): e is Ent => !!e && isSpotlight(e));
  const device = entityDevice[cameraId];
  const pick = (list: Ent[]) => list.sort((a, b) => Number(a.entity_id.startsWith('switch.')) - Number(b.entity_id.startsWith('switch.')))[0]?.entity_id ?? null;
  if (device) {
    const same = all.filter((e) => entityDevice[e.entity_id] === device);
    if (same.length) return pick(same);
  }
  const stem = cameraStem(cameraId);
  if (!stem) return null;
  return pick(all.filter((e) => !entityDevice[e.entity_id] || !device ? (e.entity_id.split('.')[1] ?? '').startsWith(`${stem}_`) : false));
}
