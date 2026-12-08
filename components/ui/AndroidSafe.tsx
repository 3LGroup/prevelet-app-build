/**
 * Android helpers for Modals and the app root (8 Dec 2026).
 *
 * The app draws edge-to-edge on Android (app.json `edgeToEdgeEnabled`), so Android
 * neither keeps a Modal's content clear of the status and navigation bars nor shrinks
 * the window for the keyboard. iOS does both itself (page sheets, automatic keyboard
 * insets), so on iOS and the web these render their children unchanged.
 */
import React from 'react'
import { KeyboardAvoidingView, Platform } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'

const ANDROID = Platform.OS === 'android'

/**
 * A full-screen sheet inside a Modal: clear of the status bar, camera cutout and
 * navigation bar, and raised above the keyboard. `color` paints the bars' area in the
 * sheet's own colour. A Modal is its own native root, so it needs its own provider.
 */
export function SheetSafeArea({ children, color }: { children: React.ReactNode; color?: string }) {
  if (!ANDROID) return <>{children}</>
  return (
    <SafeAreaProvider>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: color }}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>{children}</KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  )
}

/** Raises what it wraps above the keyboard on Android (the root, or a dialog Modal). */
export function AndroidKeyboard({ children }: { children: React.ReactNode }) {
  if (!ANDROID) return <>{children}</>
  return <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>{children}</KeyboardAvoidingView>
}
