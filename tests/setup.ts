/// <reference types="jest" />
// Shared Jest setup for unit and component tests.
import 'react-native-gesture-handler/jestSetup';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
// The app doesn't use Reanimated or worklets itself; make them look uninstalled so
// gesture-handler falls back to its plain JS path.
jest.mock('react-native-reanimated', () => {
  throw new Error('react-native-reanimated is not available in tests');
});
jest.mock('react-native-worklets', () => {
  throw new Error('react-native-worklets is not available in tests');
});
jest.mock('react-native-webrtc', () => ({
  RTCPeerConnection: jest.fn(),
  RTCView: 'RTCView',
  mediaDevices: { getUserMedia: jest.fn() },
  MediaStream: jest.fn(),
}));
jest.mock('react-native-incall-manager', () => ({ start: jest.fn(), stop: jest.fn(), setForceSpeakerphoneOn: jest.fn() }));
jest.mock('react-native-webview', () => ({ WebView: 'WebView', default: 'WebView' }));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: 'ExponentPushToken[test]' })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponseAsync: jest.fn(async () => null),
  clearLastNotificationResponseAsync: jest.fn(async () => undefined),
  AndroidImportance: { MAX: 5, HIGH: 4, DEFAULT: 3 },
}));
jest.mock('expo-audio', () => ({
  createAudioPlayer: jest.fn(() => ({ play: jest.fn(), pause: jest.fn(), seekTo: jest.fn(), remove: jest.fn(), replace: jest.fn(), volume: 1 })),
  setAudioModeAsync: jest.fn(async () => undefined),
  useAudioRecorder: jest.fn(),
  AudioModule: { requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })) },
}));
