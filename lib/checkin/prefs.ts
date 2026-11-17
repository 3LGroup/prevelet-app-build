/**
 * The person's Check-in preferences, on this device. Kept apart from the
 * shared settings store so the Check-in area owns its own state.
 *
 * dailyReminder — the single gentle 6 PM reminder (default ON). It is also
 * subject to Settings → Notifications (settingsStore.notifPush).
 */
import { Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'

const isBrowser = typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
const storage: StateStorage = {
  getItem: async (n) => (Platform.OS === 'web' ? (isBrowser ? window.localStorage.getItem(n) : null) : AsyncStorage.getItem(n)),
  setItem: async (n, v) => { if (Platform.OS === 'web') { if (isBrowser) window.localStorage.setItem(n, v) } else await AsyncStorage.setItem(n, v) },
  removeItem: async (n) => { if (Platform.OS === 'web') { if (isBrowser) window.localStorage.removeItem(n) } else await AsyncStorage.removeItem(n) },
}

interface CheckinPrefs {
  dailyReminder: boolean
  setDailyReminder: (v: boolean) => void
}

export const useCheckinPrefs = create<CheckinPrefs>()(
  persist(
    (set) => ({
      dailyReminder: true,
      setDailyReminder: (dailyReminder) => set({ dailyReminder }),
    }),
    {
      name: 'prevelet-checkin-prefs',
      storage: createJSONStorage(() => storage),
      partialize: (s) => ({ dailyReminder: s.dailyReminder }),
    },
  ),
)
