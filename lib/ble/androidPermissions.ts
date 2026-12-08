/**
 * Android asks for Bluetooth at runtime: BLUETOOTH_SCAN / BLUETOOTH_CONNECT on Android 12+,
 * fine location before that. True everywhere else (iOS asks by itself on first use).
 * Used before a native band SDK scans (the Veepoo module), which does not ask by itself.
 */
import { Platform, PermissionsAndroid } from 'react-native'

export async function ensureBluetoothPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true
  const api = Platform.Version as number
  const perms = api >= 31
    ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
    : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]
  const res = await PermissionsAndroid.requestMultiple(perms)
  return Object.values(res).every((v) => v === PermissionsAndroid.RESULTS.GRANTED)
}
