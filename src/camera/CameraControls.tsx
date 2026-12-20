import { Pressable, View } from 'react-native';

import { Spinner, T, useHaptic } from '@/components/controls';
import { Icon, type IconName } from '@/components/Icon';
import { colors } from '@/theme';

/** A round-cornered control in the bar under the camera video (spotlight, sound, talk). */
function VideoControl({
  icon,
  label,
  on,
  busy,
  danger,
  onPress,
  hint,
}: {
  icon: IconName;
  label: string;
  on?: boolean;
  busy?: boolean;
  danger?: boolean;
  onPress?: () => void;
  hint?: string;
}) {
  const haptic = useHaptic();
  const bg = danger ? '#e5484d' : on ? colors.warm : 'rgba(255,255,255,0.1)';
  const fg = on && !danger ? colors.warmIcon : '#fff';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ selected: !!on, busy: !!busy, disabled: !onPress }}
      disabled={!onPress}
      hitSlop={4}
      onPress={() => {
        haptic();
        onPress?.();
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        height: 44,
        paddingHorizontal: 16,
        borderRadius: 22,
        backgroundColor: bg,
        borderWidth: 1,
        borderColor: on || danger ? 'transparent' : 'rgba(255,255,255,0.18)',
        opacity: pressed ? 0.75 : 1,
      })}>
      {busy ? <Spinner color={fg} size="small" /> : <Icon name={icon} size={19} color={fg} />}
      <T v="label" style={{ color: fg }}>
        {label}
      </T>
    </Pressable>
  );
}

export type TalkControls = {
  available: boolean;
  phase: 'idle' | 'connecting' | 'talking' | 'error';
  micOn: boolean;
  error: string | null;
  start: () => void;
  stop: () => void;
  toggleMic: () => void;
};

/**
 * The controls in a bar under the live view (never on the video): spotlight on/off, the
 * camera's sound, and talking through the camera (push Talk, then Mute / End while
 * connected), with any note about what the camera can't do above them.
 */
export function CameraControls({
  spotlight,
  siren,
  sound,
  talk,
  talkSetup,
  notice,
  stream,
  compact,
}: {
  spotlight: { on: boolean; unavailable: boolean; toggle: () => void } | null;
  siren: { on: boolean; unavailable: boolean; toggle: () => void } | null;
  sound: { on: boolean; toggle: () => void } | null;
  talk: TalkControls;
  /** the camera has a speaker but Home Assistant doesn't offer talk yet: Talk explains the setup */
  talkSetup: (() => void) | null;
  /** a line about what this camera can't do through Home Assistant */
  notice?: string | null;
  /** a stream Home Assistant has but keeps off */
  stream?: { busy: boolean; enable: () => void } | null;
  /** full-screen video on a sideways phone: the note beside the controls, not above them */
  compact?: boolean;
}) {
  const talking = talk.phase === 'connecting' || talk.phase === 'talking';
  const message = talk.error ?? notice;
  const anyControl = !!(spotlight || siren || stream || sound || talk.available || talkSetup || talking);
  if (!message && !anyControl) return null;
  return (
    <View
      style={
        compact
          ? { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 }
          : { alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 12 }
      }>
      {message ? (
        <View accessibilityLiveRegion="polite" style={{ maxWidth: 560, flexShrink: 1, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 }}>
          <T v="caption" media style={{ textAlign: 'center' }}>
            {message}
          </T>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>
        {spotlight ? (
          <VideoControl
            icon={spotlight.on ? 'flashlight' : 'flashlightOff'}
            label={spotlight.unavailable ? 'Spotlight unavailable' : spotlight.on ? 'Spotlight on' : 'Spotlight'}
            on={spotlight.on}
            onPress={spotlight.unavailable ? undefined : spotlight.toggle}
            hint="Turns the camera's spotlight on or off"
          />
        ) : null}
        {siren ? (
          <VideoControl
            icon="siren"
            label={siren.unavailable ? 'Siren unavailable' : siren.on ? 'Stop siren' : 'Siren'}
            danger={siren.on}
            onPress={siren.unavailable ? undefined : siren.toggle}
            hint="Sounds or stops the camera's siren"
          />
        ) : null}
        {stream ? (
          <VideoControl icon="cctv" label={stream.busy ? 'Turning on live view…' : 'Turn on live view'} busy={stream.busy} onPress={stream.busy ? undefined : stream.enable} hint="Turns on this camera's stream in Home Assistant" />
        ) : null}
        {sound && !talking ? (
          <VideoControl icon={sound.on ? 'volume' : 'volumeOff'} label={sound.on ? 'Sound on' : 'Listen'} on={sound.on} onPress={sound.toggle} hint="Plays the camera's microphone" />
        ) : null}
        {talk.available && !talking ? <VideoControl icon="mic" label="Talk" onPress={talk.start} hint="Talk through the camera's speaker and hear it back" /> : null}
        {!talk.available && talkSetup ? <VideoControl icon="micOff" label="Talk" onPress={talkSetup} hint="Shows how to turn on talking in Home Assistant" /> : null}
        {talking ? (
          <>
            <VideoControl
              icon={talk.micOn ? 'mic' : 'micOff'}
              label={talk.phase === 'connecting' ? 'Connecting…' : talk.micOn ? 'Talking' : 'Muted'}
              on={talk.phase === 'talking' && talk.micOn}
              busy={talk.phase === 'connecting'}
              onPress={talk.phase === 'talking' ? talk.toggleMic : undefined}
              hint="Mutes or unmutes your microphone"
            />
            <VideoControl icon="x" label="End" danger onPress={talk.stop} hint="Stops talking through the camera" />
          </>
        ) : null}
      </View>
    </View>
  );
}
