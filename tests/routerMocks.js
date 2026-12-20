// Replacement for expo-router/build/testing-library/mocks.js (see resolver.js). Reanimated and
// worklets are mocked in setup.ts.
jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
  createURL: (path) => 'hausmarks://' + path,
  resolveScheme: () => 'hausmarks',
  addEventListener: () => ({ remove() {} }),
}));
