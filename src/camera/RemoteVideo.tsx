import { StyleSheet } from 'react-native';

import { RTCView, type MediaStream } from './rtc';

/** The camera's WebRTC video (talk mode). RemoteVideo.web.tsx: a <video> element. */
export function RemoteVideo({ stream }: { stream: MediaStream }) {
  return <RTCView streamURL={stream.toURL()} objectFit="contain" style={StyleSheet.absoluteFill} />;
}
