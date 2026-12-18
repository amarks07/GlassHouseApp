/** WebRTC in the browser (rtc.ts: react-native-webrtc on phones / tablets). */
export const RTCPeerConnection = globalThis.RTCPeerConnection;
export const RTCView = null;

export async function getMicrophone(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser can only use the microphone over https.');
  return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
}

export function audioSession(_active: boolean) {}
