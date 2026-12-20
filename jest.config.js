/** Unit + component tests (Jest via jest-expo, Android platform). E2E lives in e2e/ (Playwright). */
module.exports = {
  preset: 'jest-expo/android',
  testMatch: ['<rootDir>/tests/**/*.test.[jt]s?(x)'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  moduleNameMapper: { '^@/assets/(.*)$': '<rootDir>/assets/$1', '^@/(.*)$': '<rootDir>/src/$1' },
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts'],
  // Ratchet: raise these as coverage grows (target 100). CI fails if coverage drops below them.
  coverageThreshold: { global: { statements: 15, branches: 12, functions: 12, lines: 14 } },
  coverageReporters: ['text-summary', 'json-summary', 'lcov'],
};
