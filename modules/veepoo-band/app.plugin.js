// Android build setup for the VB10 band (Veepoo SDK). iOS needs nothing here.
//  - the app ships Veepoo's .aar / .jar files from modules/veepoo-band/android/libs (fetched by
//    scripts/ci/fetch-veepoo-android-sdk.sh; the module itself only compiles against them)
//  - the SDK's Bluetooth service, which its README says the app must declare
const { withAppBuildGradle, withAndroidManifest, AndroidConfig } = require('expo/config-plugins')

const LIBS_LINE = `    implementation fileTree(dir: "\${rootDir}/../modules/veepoo-band/android/libs", include: ["*.aar", "*.jar"]) // Veepoo SDK (VB10 band)`
const SERVICE = 'com.inuker.bluetooth.library.BluetoothService'

module.exports = function withVeepooAndroid(config) {
  config = withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes('modules/veepoo-band/android/libs')) {
      c.modResults.contents = c.modResults.contents.replace(/dependencies\s*\{/, (m) => `${m}\n${LIBS_LINE}`)
    }
    return c
  })
  config = withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults)
    app.service = app.service ?? []
    if (!app.service.some((s) => s.$?.['android:name'] === SERVICE)) {
      app.service.push({ $: { 'android:name': SERVICE, 'android:exported': 'false' } })
    }
    return c
  })
  return config
}
