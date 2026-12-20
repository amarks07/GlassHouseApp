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
    files: ['src/**/*.ts', 'src/**/*.tsx'],
    ignores: ['src/components/TextInput.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react-native',
              importNames: ['TextInput'],
              message: "Import TextInput from '@/components/TextInput' so tapping places the cursor where you tap on Android.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ['tests/**'],
    languageOptions: { globals: { ...globals.jest, ...globals.node } },
  },
]);
