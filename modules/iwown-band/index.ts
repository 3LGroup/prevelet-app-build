// Local Expo module entry for the IWOWN B9 band native module.
//
// The app does NOT import this directly: it goes through lib/ble/iwown/IwownBand.ts, which
// loads the native module by name (requireOptionalNativeModule('IwownBand')) and falls back
// to a stub on web, Expo Go and Android. This file exists so Expo autolinking finds the module.
export {}
