/** WebRTC on Android / iOS: react-native-webrtc. (rtc.web.ts: the browser's own.) */
import { mediaDevices, MediaStream, RTCPeerConnection, RTCView } from 'react-native-webrtc';
import { PermissionsAndroid, Platform } from 'react-native';
import InCallManager from 'react-native-incall-manager';

export { MediaStream, RTCPeerConnection, RTCView };

/** The microphone, asking for permission first (Android). */
export async function getMicrophone(): Promise<MediaStream> {
  if (Platform.OS === 'android') {
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    if (r !== PermissionsAndroid.RESULTS.GRANTED) throw new Error('Microphone permission was not given.');
  }
  return (await mediaDevices.getUserMedia({ audio: true, video: false })) as MediaStream;
}

/** Play the camera through the loudspeaker (not a phone's earpiece) while talking. */
export function audioSession(active: boolean) {
  try {
    if (active) {
      InCallManager.start({ media: 'video' });
      InCallManager.setForceSpeakerphoneOn(true);
    } else {
      InCallManager.setForceSpeakerphoneOn(false);
      InCallManager.stop();
    }
  } catch {
    // older builds without the module: the system picks the speaker
  }
}
