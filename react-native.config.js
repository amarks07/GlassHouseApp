// The Android Auto library also has a CarPlay half that needs its own iOS app setup.
// Haus Marks is an Android app, so keep it out of iOS builds.
module.exports = {
  dependencies: {
    '@iternio/react-native-auto-play': { platforms: { ios: null } },
  },
};
