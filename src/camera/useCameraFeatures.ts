import { useCallback, useEffect, useState } from 'react';

import { useAllEntities, useHass } from '@/ha/HomeAssistantProvider';
import { cameraInfos } from '@/ha/cameras';
import { streamEntityFor } from '@/widgets/cameraStreams';
import { cameraFeatures, type Caps, type RegEntry } from './features';

// the full entity registry (with turned-off entities), shared by every camera view for a minute
let cache: { at: number; list: RegEntry[] } | null = null;

/** What this camera can do, from what Home Assistant offers for it (see features.ts). */
export function useCameraFeatures(cameraId: string) {
  const { status, store, sendMessage } = useHass();
  const entities = useAllEntities();
  const live = status === 'connected';
  const [registry, setRegistry] = useState<RegEntry[] | null>(cache?.list ?? null);
  const [caps, setCaps] = useState<{ id: string; caps: Caps | null } | null>(null);
  const [tick, setTick] = useState(0);
  const stream = streamEntityFor(cameraId, cameraInfos(entities, store.entityDevice), 'fluent');

  useEffect(() => {
    if (!live) return;
    if (cache && Date.now() - cache.at < 60_000 && tick === 0) return;
    let gone = false;
    sendMessage<RegEntry[]>({ type: 'config/entity_registry/list' })
      .then((list) => {
        cache = { at: Date.now(), list };
        if (!gone) setRegistry(list);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [live, sendMessage, tick]);

  useEffect(() => {
    if (!live || !stream) return;
    let gone = false;
    sendMessage<Caps>({ type: 'camera/capabilities', entity_id: stream })
      .then((c) => !gone && setCaps({ id: stream, caps: c }))
      .catch(() => !gone && setCaps({ id: stream, caps: null }));
    return () => {
      gone = true;
    };
  }, [live, stream, sendMessage]);

  const features = cameraFeatures({
    cameraId,
    stream,
    states: entities,
    registry: live ? registry : null,
    entityDevice: store.entityDevice,
    caps: caps?.id === stream ? caps.caps : null,
  });

  /** Turn on a streaming entity Home Assistant has but keeps off; the integration reloads in about 30 s. */
  const enableStream = useCallback(
    async (entityId: string) => {
      await sendMessage({ type: 'config/entity_registry/update', entity_id: entityId, disabled_by: null });
      cache = null;
      setTimeout(() => setTick((t) => t + 1), 35_000);
    },
    [sendMessage],
  );

  return { ...features, enableStream, known: live && !!registry };
}
