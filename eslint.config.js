// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const globals = require('globals');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*', 'design/**', 'public/**', 'coverage/**', 'playwright-report/**', 'test-results/**', 'supabase/functions/**'],
  },
  {
    files: ['*.config.js', 'e2e/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['tests/**'],
    languageOptions: { globals: { ...globals.jest, ...globals.node } },
  },
]);
