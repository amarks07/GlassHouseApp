import { CameraView, useCameraPermissions } from 'expo-camera';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { decode } from 'jpeg-js';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { changedFraction, toGray } from './rules';

const THRESHOLD = { low: 0.25, medium: 0.12, high: 0.06 } as const;
const INTERVAL_MS = 1500;

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Watches the tablet's front camera for movement. Every 1.5 s it takes a tiny frame,
 * shrinks it to 32 px wide, and compares it with the previous one. Frames stay on the
 * device and are deleted straight away. Renders an invisible 2×2 preview.
 */
export function CameraMotion({ sensitivity, onMotion }: { sensitivity: keyof typeof THRESHOLD; onMotion: () => void }) {
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const granted = !!permission?.granted;

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) requestPermission();
  }, [permission, requestPermission]);

  useEffect(() => {
    if (!granted) return;
    let busy = false;
    let prev: Uint8Array | null = null;
    const tick = async () => {
      if (busy || !camera.current) return;
      busy = true;
      let uri: string | undefined;
      try {
        const pic = await camera.current.takePictureAsync({ quality: 0.05, shutterSound: false, skipProcessing: true });
        uri = pic.uri;
        const small = await ImageManipulator.manipulate(pic.uri).resize({ width: 32 }).renderAsync();
        const saved = await small.saveAsync({ base64: true, format: SaveFormat.JPEG, compress: 0.8 });
        if (saved.base64) {
          const img = decode(base64ToBytes(saved.base64), { useTArray: true, formatAsRGBA: true });
          const gray = toGray(img.data);
          if (prev && changedFraction(prev, gray) > THRESHOLD[sensitivity]) onMotion();
          prev = gray;
        }
        try {
          new File(saved.uri).delete();
        } catch {}
      } catch {
        // camera busy or briefly unavailable; try again next tick
      } finally {
        if (uri) {
          try {
            new File(uri).delete();
          } catch {}
        }
        busy = false;
      }
    };
    const t = setInterval(tick, INTERVAL_MS);
    return () => clearInterval(t);
  }, [granted, sensitivity, onMotion]);

  if (!granted) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: 2, height: 2, opacity: 0.01, left: 0, top: 0 }}>
      <CameraView ref={camera} facing="front" animateShutter={false} style={{ width: 2, height: 2 }} />
    </View>
  );
}
