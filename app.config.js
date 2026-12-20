/* global __dirname */
// Adds Firebase (needed for push notifications on Android) once google-services.json is in
// the project. Everything else is in app.json.
/* global __dirname -- app.config.js runs in Node */
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const file = './google-services.json';
  if (!fs.existsSync(path.join(__dirname, file))) return config;
  return { ...config, android: { ...config.android, googleServicesFile: file } };
};
