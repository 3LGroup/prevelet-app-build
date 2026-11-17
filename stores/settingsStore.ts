import { create } from 'zustand'
import { createJSONStorage, persist, StateStorage } from 'zustand/middleware'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'

const isBrowser = typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
const storage: StateStorage = {
  getItem: async (n) => (Platform.OS === 'web' ? (isBrowser ? window.localStorage.getItem(n) : null) : AsyncStorage.getItem(n)),
  setItem: async (n, v) => { if (Platform.OS === 'web') { if (isBrowser) window.localStorage.setItem(n, v) } else await AsyncStorage.setItem(n, v) },
  removeItem: async (n) => { if (Platform.OS === 'web') { if (isBrowser) window.localStorage.removeItem(n) } else await AsyncStorage.removeItem(n) },
}

export type Language = 'en' | 'ar'

interface SettingsState {
  language: Language
  largeText: boolean
  highContrast: boolean
  voiceGuidance: boolean
  visualAlerts: boolean      // hearing-impairment: flashing/visual alerts (opt-in)
  simulationMode: boolean    // demo: stream simulated vitals/glucose. Default OFF so a
                             // hard refresh never re-enables fake data over a real device.
  pairedBand: string | null  // name of the band found on the Connect screen; the home
                             // screen reconnects to it on its own when this is set
  // "Start My Health": a caregiver account using its own health record right
  // now (lib/role.ts activeRole). Per device; cleared on sign-out.
  myHealthMode: boolean
  // Notification preferences (Settings → Notifications). Emergencies — SOS,
  // falls, the "Are you okay?" check — ignore these: they always alert.
  notifPush: boolean
  notifSound: boolean
  notifMedReminders: boolean
  notifHigh: boolean
  notifMedium: boolean
  notifLow: boolean
  setNotif: (patch: Partial<Pick<SettingsState, 'notifPush' | 'notifSound' | 'notifMedReminders' | 'notifHigh' | 'notifMedium' | 'notifLow'>>) => void
  setLanguage: (l: Language) => void
  setLargeText: (v: boolean) => void
  setHighContrast: (v: boolean) => void
  setVoiceGuidance: (v: boolean) => void
  setVisualAlerts: (v: boolean) => void
  setSimulationMode: (v: boolean) => void
  setPairedBand: (name: string | null) => void
  setMyHealthMode: (v: boolean) => void
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      language: 'en',
      largeText: false,
      highContrast: false,
      voiceGuidance: false,
      visualAlerts: false,
      simulationMode: false,
      pairedBand: null,
      myHealthMode: false,
      notifPush: true,
      notifSound: true,
      notifMedReminders: true,
      notifHigh: true,
      notifMedium: true,
      notifLow: false,
      setNotif: (patch) => set(patch),
      setLanguage: (language) => set({ language }),
      setLargeText: (largeText) => set({ largeText }),
      setHighContrast: (highContrast) => set({ highContrast }),
      setVoiceGuidance: (voiceGuidance) => set({ voiceGuidance }),
      setVisualAlerts: (visualAlerts) => set({ visualAlerts }),
      setSimulationMode: (simulationMode) => set({ simulationMode }),
      setPairedBand: (pairedBand) => set({ pairedBand }),
      setMyHealthMode: (myHealthMode) => set({ myHealthMode }),
    }),
    { name: 'vitala-settings', storage: createJSONStorage(() => storage) }
  )
)

export default useSettingsStore
