// Tells the Android Auto library which kind of car app this is. "iot" (smart home) gets the lean
// manifest; the library's default is a navigation app.
const { withGradleProperties } = require('expo/config-plugins');

const KEY = 'ReactNativeAutoPlay_androidAutoAppCategory';

module.exports = (config) =>
  withGradleProperties(config, (c) => {
    c.modResults = c.modResults.filter((p) => p.type !== 'property' || p.key !== KEY);
    c.modResults.push({ type: 'property', key: KEY, value: 'iot' });
    return c;
  });
