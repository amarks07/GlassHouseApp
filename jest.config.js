/** Unit + component tests (Jest via jest-expo, Android platform). E2E lives in e2e/ (Playwright). */
const preset = require('jest-expo/android/jest-preset');

const esmPackages = ['lucide-react-native', 'home-assistant-js-websocket'];

module.exports = {
  preset: 'jest-expo/android',
  testMatch: ['<rootDir>/tests/**/*.test.[jt]s?(x)'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  resolver: '<rootDir>/tests/resolver.js',
  // the whole-app crawl tests are memory hungry: recycle workers and don't run too many at once
  maxWorkers: '50%',
  workerIdleMemoryLimit: '1500MB',
  moduleNameMapper: { '^@/assets/(.*)$': '<rootDir>/assets/$1', '^@/(.*)$': '<rootDir>/src/$1' },
  transform: { ...preset.transform, '\\.mjs$': preset.transform['\\.[jt]sx?$'] },
  transformIgnorePatterns: [
    preset.transformIgnorePatterns[0].replace('(?!(', `(?!(${esmPackages.join('|')}|`),
    ...preset.transformIgnorePatterns.slice(1),
  ],
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts'],
  // Ratchet: raise these as coverage grows (target 100). CI fails if coverage drops below them.
  coverageThreshold: { global: { statements: 64, branches: 52, functions: 59, lines: 67 } },
  coverageReporters: ['text-summary', 'json-summary', 'lcov'],
};
