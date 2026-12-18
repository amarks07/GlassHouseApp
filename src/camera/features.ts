/**
 * What a camera can do, read from what Home Assistant offers for it rather than from the
 * model: the entities on the camera's device (enabled or not) and the camera's own
 * capabilities (camera/capabilities). Works for any Reolink model (wired, battery via Home
 * Hub/NVR, doorbells, floodlight cams) and any other camera integration. Pure; tested in
 * tests/features.test.mjs.
 */
import { findSpotlight } from './spotlight.ts';

type Ent = { entity_id: string; state: string; attributes: { friendly_name?: string; supported_features?: number } };
export type RegEntry = {
  entity_id: string;
  device_id?: string | null;
  disabled_by?: string | null;
  translation_key?: string | null;
  original_name?: string | null;
  name?: string | null;
  platform?: string | null;
};
/** camera/capabilities: two_way_audio is true only when the camera can talk back, WebRTC works and the Labs feature is on */
export type Caps = { frontend_stream_types?: string[]; two_way_audio?: boolean };

export type TalkSupport =
  | 'ready' // Home Assistant says this camera can talk now
  | 'try' // older Home Assistant that doesn't say: worth trying
  | 'setup' // the camera has a speaker but Home Assistant doesn't offer talk yet (Labs / RTSP)
  | 'none';

export type CameraFeatures = {
  /** the camera entity that streams video and sound, if any */
  stream: string | null;
  /** a streaming entity Home Assistant has but that is turned off */
  disabledStream: { entity_id: string; name: string } | null;
  spotlight: string | null;
  siren: string | null;
  listen: boolean;
  talk: TalkSupport;
  battery: boolean;
  /** Home Assistant only gets snapshots from this camera */
  snapshotOnly: boolean;
};

const words = (r: RegEntry) => `${r.entity_id} ${r.translation_key ?? ''} ${r.original_name ?? ''} ${r.name ?? ''}`.toLowerCase();
const isSnapshot = (r: RegEntry) => /snapshot/.test(words(r));
const SPEAKER = /volume_speak|volume speak|speak|talk|two_way|two-way|doorbell|chime|volume/;

export function cameraFeatures({
  cameraId,
  stream,
  states,
  registry,
  entityDevice,
  caps,
}: {
  cameraId: string;
  /** the streaming sibling picked for this camera (cameraStreams.streamEntityFor) */
  stream: string | null;
  states: Record<string, Ent | undefined>;
  registry: RegEntry[] | null;
  entityDevice: Record<string, string>;
  caps: Caps | null;
}): CameraFeatures {
  const device = entityDevice[cameraId] ?? registry?.find((r) => r.entity_id === cameraId)?.device_id ?? undefined;
  const onDevice = device && registry ? registry.filter((r) => r.device_id === device) : [];
  const live = (id: string | null) => !!id && !!states[id] && states[id]!.state !== 'unavailable' && ((states[id]!.attributes.supported_features ?? 0) & 2) === 2;
  const streamId = live(stream) ? stream : null;

  const cams = onDevice.filter((r) => r.entity_id.startsWith('camera.'));
  const hidden = streamId ? null : (cams.filter((r) => r.disabled_by && !isSnapshot(r)).sort((a, b) => Number(/main|clear/.test(words(a))) - Number(/main|clear/.test(words(b))))[0] ?? null);

  const sirens = Object.keys(states).filter((id) => id.startsWith('siren.') && (device ? entityDevice[id] === device : false));
  const battery = onDevice.some((r) => /battery|sleep/.test(words(r)));
  const speaker = onDevice.some((r) => (r.entity_id.startsWith('number.') || r.entity_id.startsWith('select.') || r.entity_id.startsWith('switch.')) && SPEAKER.test(words(r)));

  let talk: TalkSupport = 'none';
  if (streamId) {
    if (caps?.two_way_audio) talk = 'ready';
    else if (!caps) talk = registry && device ? (speaker ? 'try' : 'none') : 'try';
    else if (speaker) talk = 'setup';
  }

  return {
    stream: streamId,
    disabledStream: hidden ? { entity_id: hidden.entity_id, name: hidden.name || hidden.original_name || hidden.entity_id } : null,
    spotlight: findSpotlight(cameraId, states as never, entityDevice),
    siren: sirens[0] ?? null,
    listen: !!streamId,
    talk,
    battery,
    snapshotOnly: !streamId && !hidden,
  };
}
