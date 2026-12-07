// app.json is the app's configuration. This file only adds what exists on the build
// machine: Android push (Firebase Cloud Messaging) needs google-services.json, which the
// Android workflow writes from the GOOGLE_SERVICES_JSON secret. Without it the Android app
// still builds and runs; it just gets no push token.
const fs = require('fs')
const path = require('path')

module.exports = ({ config }) => {
  const googleServices = path.join(__dirname, 'google-services.json')
  if (!fs.existsSync(googleServices)) return config
  return { ...config, android: { ...config.android, googleServicesFile: './google-services.json' } }
}
