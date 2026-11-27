// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'android/*', 'ios/*', 'scripts/*'],
  },
  {
    rules: {
      // Edit forms fill their fields once when the record finishes loading from SQLite
      // (guarded by a 'loaded' flag). That is intentional, so keep it visible as a warning only.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
]);
