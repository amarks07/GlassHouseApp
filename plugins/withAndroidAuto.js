// Tells the Android Auto library which kind of car app this is. "iot" (smart home) gets the lean
// manifest; the library's default is a navigation app.
//
// This has to be an `ext` value in the root build.gradle. The library's README suggests
// gradle.properties, but the library ships its own gradle.properties, and Gradle prefers that one.
const { withProjectBuildGradle } = require('expo/config-plugins');

const LINE = 'ext.androidAutoAppCategory = "iot"';

module.exports = (config) =>
  withProjectBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes(LINE)) c.modResults.contents += `\n// Android Auto: a smart home app (plugins/withAndroidAuto.js)\n${LINE}\n`;
    return c;
  });
