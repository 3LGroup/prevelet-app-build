import { createClient } from '@supabase/supabase-js'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'

// Check if we're running in a browser environment
const isBrowser = typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'

// Custom lock function that bypasses navigator.locks API issues
// This prevents the "signal is aborted without reason" error
const noOpLock = async <R>(
  name: string,
  acquireTimeout: number,
  fn: () => Promise<R>
): Promise<R> => {
  // Simply execute the function without any locking
  // This is safe for single-user mobile apps
  return fn()
}

// Custom storage adapter for Supabase auth
// Uses AsyncStorage on native (no size limit), localStorage on web
// IMPORTANT: Must handle errors gracefully to prevent auth hangs
const StorageAdapter = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      if (Platform.OS === 'web') {
        if (isBrowser) {
          return window.localStorage.getItem(key)
        }
        return null
      }
      // Use AsyncStorage on iOS/Android - no 2KB limit like SecureStore
      const value = await AsyncStorage.getItem(key)
      return value
    } catch (error) {
      console.error('[StorageAdapter] getItem error:', key, error)
      // Return null on error - Supabase will treat as no session
      return null
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    try {
      if (Platform.OS === 'web') {
        if (isBrowser) {
          window.localStorage.setItem(key, value)
        }
        return
      }
      await AsyncStorage.setItem(key, value)
    } catch (error) {
      console.error('[StorageAdapter] setItem error:', key, error)
      // Silently fail - session won't persist but app won't crash
    }
  },
  removeItem: async (key: string): Promise<void> => {
    try {
      if (Platform.OS === 'web') {
        if (isBrowser) {
          window.localStorage.removeItem(key)
        }
        return
      }
      await AsyncStorage.removeItem(key)
    } catch (error) {
      console.error('[StorageAdapter] removeItem error:', key, error)
      // Silently fail
    }
  },
}

export const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || ''
export const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || ''

// Warn instead of throwing to prevent white screen on web if env vars are missing
if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    'Missing Supabase environment variables. ' +
    'Please ensure EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY are set in your .env file. ' +
    'Auth features will not work until these are configured.'
  )
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: StorageAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    flowType: 'implicit',
    // Use custom lock on ALL platforms to prevent lock timeout issues
    lock: noOpLock,
  },
})

// Helper to clear stuck Supabase auth data directly from storage
export const clearSupabaseStorage = async () => {
  console.log('[Supabase] Clearing all auth storage...')

  // Known Supabase auth keys
  const supabaseKeys = [
    `sb-${supabaseUrl.split('//')[1]?.split('.')[0]}-auth-token`,
    `sb-clcdhxeahwhjkmgkdixb-auth-token`,
    'supabase.auth.token',
  ]

  // Zustand persist keys
  const zustandKeys = [
    'vitala-auth-v2',
    'vitala-auth',
  ]

  const allKeys = [...supabaseKeys, ...zustandKeys]

  if (Platform.OS === 'web') {
    if (isBrowser) {
      // Clear all related keys from localStorage
      Object.keys(localStorage)
        .filter(k => k.startsWith('sb-') || k.includes('supabase') || k.includes('vitala'))
        .forEach(k => {
          console.log('[Supabase] Removing web key:', k)
          localStorage.removeItem(k)
        })
    }
  } else {
    // iOS/Android - clear from AsyncStorage
    for (const key of allKeys) {
      try {
        console.log('[Supabase] Removing native key:', key)
        await AsyncStorage.removeItem(key)
      } catch (e) {
        // Key might not exist, that's ok
      }
    }
  }

  console.log('[Supabase] Storage cleared')
}
