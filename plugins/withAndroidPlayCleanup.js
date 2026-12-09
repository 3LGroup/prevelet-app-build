// Takes out of the Android build what libraries add but Prevelet never uses, so Google Play's
// review asks nothing about it (9 Dec 2026):
//  - expo-location's background location service (foregroundServiceType "location"). Prevelet
//    reads the location once, while the app is open, when someone asks for help
//    (services/location.ts). A declared background location service makes Play ask for a
//    declaration form and a video.
// Unused permissions are blocked in app.json (`android.blockedPermissions`), which writes
// tools:node="remove" for each; lib/__tests__/androidPlayCleanup.test.ts keeps both lists in step.
const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins')

const REMOVED_SERVICES = ['expo.modules.location.services.LocationTaskService']

module.exports = function withAndroidPlayCleanup(config) {
  return withAndroidManifest(config, (c) => {
    const manifest = AndroidConfig.Manifest.ensureToolsAvailable(c.modResults)
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest)
    app.service = (app.service ?? []).filter((s) => !REMOVED_SERVICES.includes(s.$?.['android:name']))
    for (const name of REMOVED_SERVICES) {
      app.service.push({ $: { 'android:name': name, 'tools:node': 'remove' } })
    }
    c.modResults = manifest
    return c
  })
}

module.exports.REMOVED_SERVICES = REMOVED_SERVICES
