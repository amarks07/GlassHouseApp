// expo-router's testing library installs its own Reanimated/worklets mocks, which break
// gesture-handler v3 hooks. Point it at ours instead (tests/routerMocks.js).
const path = require('node:path');

module.exports = (request, options) => {
  const resolved = options.defaultResolver(request, options);
  if (resolved.endsWith(path.join('expo-router', 'build', 'testing-library', 'mocks.js'))) {
    return path.join(__dirname, 'routerMocks.js');
  }
  return resolved;
};
