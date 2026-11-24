// Local Expo module entry for the Veepoo (VB10, sold as MF91 PRO) band native module.
//
// The app does NOT import this directly — it goes through the adapter facade
// `lib/ble/veepoo/VeepooBand.ts`, which loads the native module by name via
// `requireOptionalNativeModule('VeepooBand')` and falls back to a stub on web /
// Expo Go. This file exists so Expo autolinking discovers the module.
export {}
