import { useState } from 'react';
import { View } from 'react-native';

import { Button, Chip, Segmented, T, Toggle } from '@/components/controls';
import { CodeBlock } from '@/components/CodeBlock';
import { Glass } from '@/components/Glass';
import { HAUS_MARKS_TARGET, PUSH_YAML, pushDeviceName } from '@/push/push';
import { usePushDevice } from '@/push/usePushDevice';
import { Row } from '@/components/SettingsKit';
import { colors } from '@/theme';
import { cameraDeepLink, DETECTION_KINDS, DETECTION_LABEL, targetName, type DetectionKind } from './detections';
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
 * doorbell press, package or motion. Sent by Home Assistant (works with Haus Marks closed) to
 * Haus Marks on every registered phone and tablet, and to phones with the Home Assistant app
 * if there are any; tapping one opens the camera's live view in Haus Marks.
 */
export function DetectionAlertsCard({ sec }: { sec: ReturnType<typeof useSecurity> }) {
  const { detect, applyDetect, detectCameras, phones, services, reloadServices, servicesLoaded, live, busy, error, prefs, modeEntity, testAlert } = sec;
  const pushDev = usePushDevice(services);
  const [testing, setTesting] = useState<string | null>(null);
  const [tested, setTested] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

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
    setTestError(null);
    try {
      if (t === HAUS_MARKS_TARGET) await pushDev.test(detectCameras[0] ? cameraDeepLink(detectCameras[0].camera) : undefined);
      else await testAlert(t);
      setTested(t);
    } catch (e) {
      setTested(null);
      setTestError(e instanceof Error ? e.message : String(e));
    } finally {
      setTesting(null);
    }
  };

  return (
    <Glass radius={24} style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
      <Row
        first
        title="Push alerts for detections"
        hint="Your phones and tablets get a notification when a camera spots something. Tap it to open that camera live in Haus Marks. Sent by Home Assistant, so it works with the app closed."
        right={<Toggle value={detect.enabled} onChange={(v) => applyDetect({ enabled: v, ...(v && !detect.targets.length ? { targets: [HAUS_MARKS_TARGET] } : {}) })} loading={busy} />}
      />

      {detect.enabled && (
        <>
          <Row
            title="This device"
            hint={
              !pushDev.supported
                ? 'Alerts arrive in the Haus Marks app: turn this on there, on each phone or tablet that should get them.'
                : pushDev.error
                  ? pushDev.error
                  : pushDev.registered
                    ? `${pushDev.deviceName} gets alerts.`
                    : `Get alerts on ${pushDev.deviceName}. Haus Marks asks to show notifications.`
            }
            right={
              pushDev.supported ? (
                <Toggle
                  value={pushDev.registered}
                  loading={pushDev.busy}
                  onChange={(v) => {
                    if (!v) return void pushDev.disable();
                    pushDev
                      .enable()
                      .then(() => (detect.targets.includes(HAUS_MARKS_TARGET) ? undefined : applyDetect({ targets: [...detect.targets, HAUS_MARKS_TARGET] })))
                      .catch(() => {});
                  }}
                />
              ) : undefined
            }
          />

          {servicesLoaded && !pushDev.hasCommand && (
            <Row
              stack
              title="One-time Home Assistant setup"
              hint="Home Assistant sends Haus Marks alerts with this command. Add it to configuration.yaml (File editor or Studio Code Server add-on), then restart Home Assistant (Settings → System → Restart)."
              right={
                <View style={{ gap: 8 }}>
                  <CodeBlock text={PUSH_YAML} label="configuration.yaml lines" />
                  <Button label="I've added it — check again" icon="refresh" onPress={reloadServices} />
                </View>
              }
            />
          )}

          <Row
            stack
            title="Send to"
            hint={
              pushDev.devices.length
                ? `Haus Marks on ${pushDev.devices.map(pushDeviceName).join(', ')}${phones.length ? ', plus phones with the Home Assistant app' : ''}.`
                : phones.length
                  ? 'No Haus Marks devices yet: turn on “This device” in the app on your phone or tablet. Phones with the Home Assistant app are listed too.'
                  : 'No devices yet: turn on “This device” in the Haus Marks app on your phone or tablet.'
            }
            right={
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <Chip
                    index={0}
                    icon="phone"
                    label={`Haus Marks${pushDev.devices.length ? ` · ${pushDev.devices.length} device${pushDev.devices.length === 1 ? '' : 's'}` : ''}`}
                    active={detect.targets.includes(HAUS_MARKS_TARGET)}
                    onPress={() => applyDetect({ targets: toggle(detect.targets, HAUS_MARKS_TARGET) })}
                  />
                  {phones.map((t, i) => (
                    <Chip key={t} index={i + 1} icon="phone" label={`${targetName(t)} (Home Assistant app)`} active={detect.targets.includes(t)} onPress={() => applyDetect({ targets: toggle(detect.targets, t) })} />
                  ))}
                </View>
                {detect.targets.length > 0 && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    {detect.targets
                      .filter((t) => t !== HAUS_MARKS_TARGET || (pushDev.hasCommand && pushDev.devices.length > 0))
                      .map((t) => (
                        <Button key={t} label={t === HAUS_MARKS_TARGET ? 'Send a test to Haus Marks' : `Send a test to ${targetName(t)}`} icon="bell" loading={testing === t} onPress={() => sendTest(t)} />
                      ))}
                    {tested ? <T v="caption">Sent — it should arrive in a few seconds.</T> : null}
                    {testError ? <T v="caption" style={{ color: colors.red }}>{`Couldn't send: ${testError}`}</T> : null}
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
