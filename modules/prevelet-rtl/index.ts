/**
 * Native layout direction for UIKit / SwiftUI (see ios/PreveletRTLModule.swift).
 * A no-op where the native module is absent (web, Android, Expo Go).
 */
import { requireOptionalNativeModule } from 'expo-modules-core'

const Native = requireOptionalNativeModule<{ setRTL(rtl: boolean): void }>('PreveletRTL')

export function setNativeRTL(rtl: boolean): void {
  try { Native?.setRTL(rtl) } catch {}
}
