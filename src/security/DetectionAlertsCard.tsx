import { useState } from 'react';
import { View } from 'react-native';

import { Button, Chip, Segmented, T, Toggle } from '@/components/controls';
import { Glass } from '@/components/Glass';
import { Row } from '@/components/SettingsKit';
import { colors } from '@/theme';
import { DETECTION_KINDS, DETECTION_LABEL, targetName, type DetectionKind } from './detections';
import type { useSecurity } from './useSecurity';

const KIND_ICON: Record<DetectionKind, 'person' | 'car' | 'paw' | 'bell' | 'box' | 'motion'> = {
  person: 'person',
  vehicle: 'car',
  animal: 'paw',
  visitor: 'bell',
  package: 'box',
  motion: 'motion',
};
const COOLDOWNS = [
  { value: '0', label: 'None' },
  { value: '30', label: '30 s' },
  { value: '60', label: '1 min' },
  { value: '300', label: '5 min' },
];

const toggle = <X,>(list: X[], x: X) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

/**
 * Security tab: push notifications when a Reolink camera detects a person, vehicle, animal,
 * doorbell press, package or motion. Sent by Home Assistant through the Home Assistant app on
 * each phone (works with Glass House closed), with a snapshot; tapping one opens the camera's
 * live view in Glass House.
 */
export function DetectionAlertsCard({ sec }: { sec: ReturnType<typeof useSecurity> }) {
  const { detect, applyDetect, detectCameras, phones, servicesLoaded, live, busy, error, prefs, modeEntity, testAlert } = sec;
  const [testing, setTesting] = useState<string | null>(null);
  const [tested, setTested] = useState<string | null>(null);

  if (!detectCameras.length) {
    return (
      <Glass radius={24} style={{ padding: 16 }}>
        <T v="body">Detection alerts</T>
        <T v="caption" style={{ marginTop: 6 }}>
          {live
            ? 'No Reolink detection sensors found. They come with the Reolink integration in Home Assistant (person, vehicle, animal, doorbell, package and motion sensors per camera).'
            : 'Connect to Home Assistant to set up push alerts for camera detections.'}
        </T>
      </Glass>
    );
  }

  const available = DETECTION_KINDS.filter((k) => detectCameras.some((c) => c.sensors[k]));
  const chosenCams = detect.cameras ?? detectCameras.map((c) => c.key);
  const armedNote = modeEntity
    ? `Only while the cameras are on per the settings above${prefs.presence ? ' (armed and nobody home)' : ' (armed)'}.`
    : 'Only while the security mode is armed.';

  const sendTest = async (t: string) => {
    setTesting(t);
    try {
      await testAlert(t);
      setTested(t);
    } catch {
      setTested(null);
    } finally {
      setTesting(null);
    }
  };

  return (
    <Glass radius={24} style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
      <Row
        first
        title="Push alerts for detections"
        hint="Your phones get a notification with a snapshot when a camera spots something. Tap it to open that camera live in Glass House. Sent by Home Assistant, so it works with the app closed."
        right={<Toggle value={detect.enabled} onChange={(v) => applyDetect({ enabled: v, ...(v && !detect.targets.length ? { targets: phones } : {}) })} loading={busy} />}
      />

      {detect.enabled && (
        <>
          <Row
            stack
            title="Phones"
            hint={
              phones.length
                ? 'Phones with the Home Assistant app signed in to this home.'
                : servicesLoaded
                  ? 'No phones found. Install the Home Assistant app on your phone and sign in to this Home Assistant — it shows up here.'
                  : 'Looking for phones…'
            }
            right={
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {phones.map((t, i) => (
                    <Chip key={t} index={i} icon="phone" label={targetName(t)} active={detect.targets.includes(t)} onPress={() => applyDetect({ targets: toggle(detect.targets, t) })} />
                  ))}
                </View>
                {detect.targets.length > 0 && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    {detect.targets.map((t) => (
                      <Button key={t} label={`Send a test to ${targetName(t)}`} icon="bell" loading={testing === t} onPress={() => sendTest(t)} />
                    ))}
                    {tested ? <T v="caption">Sent — it should arrive in a few seconds.</T> : null}
                  </View>
                )}
              </View>
            }
          />

          <Row
            stack
            title="Alert for"
            right={
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {available.map((k, i) => (
                  <Chip key={k} index={i} icon={KIND_ICON[k]} label={DETECTION_LABEL[k]} active={detect.kinds.includes(k)} onPress={() => applyDetect({ kinds: toggle(detect.kinds, k) })} />
                ))}
              </View>
            }
          />

          <Row
            stack
            title="Cameras"
            right={
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {detectCameras.map((c, i) => (
                  <Chip key={c.key} index={i} icon="camera" label={c.name} active={chosenCams.includes(c.key)} onPress={() => applyDetect({ cameras: toggle(chosenCams, c.key) })} />
                ))}
              </View>
            }
          />

          <Row
            title="Only when the cameras are on"
            hint={detect.onlyWhenArmed ? armedNote : 'Alerts any time, whatever the security mode.'}
            right={<Toggle value={detect.onlyWhenArmed} onChange={(v) => applyDetect({ onlyWhenArmed: v })} loading={busy} />}
          />

          <Row
            stack
            title="Quiet time after an alert"
            hint="Per camera: more detections in this time don't send another alert."
            right={<Segmented value={String(detect.cooldown)} options={COOLDOWNS} onChange={(v) => applyDetect({ cooldown: Number(v) })} />}
          />
        </>
      )}

      {error ? (
        <T v="caption" style={{ color: colors.red, paddingVertical: 10 }}>{`Couldn't save to Home Assistant: ${error}`}</T>
      ) : detect.enabled && !detect.targets.length ? (
        <T v="caption" style={{ paddingVertical: 10 }}>Choose at least one phone to get alerts.</T>
      ) : detect.enabled ? (
        <T v="caption" style={{ paddingVertical: 10 }}>{busy ? 'Saving to Home Assistant…' : 'Saved to Home Assistant as one automation per camera.'}</T>
      ) : null}
    </Glass>
  );
}
