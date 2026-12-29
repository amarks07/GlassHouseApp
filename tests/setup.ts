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
jest.mock('react-native-webview', () => {
  const { createElement, useImperativeHandle } = jest.requireActual('react');
  const WebView = ({ ref, ...props }: { ref?: unknown }) => {
    useImperativeHandle(ref, () => ({ injectJavaScript: () => {} }));
    return createElement('WebView', props);
  };
  return { WebView, default: WebView };
});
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
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3, High: 4 },
  GeofencingEventType: { Enter: 1, Exit: 2 },
  getBackgroundPermissionsAsync: jest.fn(async () => ({ status: 'denied', granted: false })),
  requestBackgroundPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 41.88, longitude: -87.63, accuracy: 10 } })),
  hasStartedGeofencingAsync: jest.fn(async () => false),
  startGeofencingAsync: jest.fn(async () => undefined),
  stopGeofencingAsync: jest.fn(async () => undefined),
}));
jest.mock('expo-task-manager', () => ({ defineTask: jest.fn(), isTaskDefined: jest.fn(() => true) }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({ type: 'opened' })) }));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: null })) }));
jest.mock('expo-screen-orientation', () => ({
  OrientationLock: { DEFAULT: 0, PORTRAIT_UP: 3, LANDSCAPE: 5 },
  lockAsync: jest.fn(async () => undefined),
  unlockAsync: jest.fn(async () => undefined),
}));
