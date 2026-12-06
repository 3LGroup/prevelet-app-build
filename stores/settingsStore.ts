import { create } from 'zustand'
import { createJSONStorage, persist, StateStorage } from 'zustand/middleware'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import type { BandKind } from '../lib/ble/drivers/types'

const isBrowser = typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
const storage: StateStorage = {
  getItem: async (n) => (Platform.OS === 'web' ? (isBrowser ? window.localStorage.getItem(n) : null) : AsyncStorage.getItem(n)),
  setItem: async (n, v) => { if (Platform.OS === 'web') { if (isBrowser) window.localStorage.setItem(n, v) } else await AsyncStorage.setItem(n, v) },
  removeItem: async (n) => { if (Platform.OS === 'web') { if (isBrowser) window.localStorage.removeItem(n) } else await AsyncStorage.removeItem(n) },
}

export type Language = 'en' | 'ar'
/** The band families the app can pair (lib/ble/drivers). */
export type { BandKind }

export interface SleepAlarm {
  hour: number
  minute: number
  repeats: boolean
  /** alarmkit = a real iOS 26 alarm; notification = a sound notification; clock = Android's Clock app. */
  kind: 'alarmkit' | 'notification' | 'clock'
  id?: string
}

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
  pairedBandKind: BandKind | null // which band family: 'veepoo' (VB10), 'iwown' (B9), 'jstyle' or 'h59'
  pairedBandId: string | null     // the band's MAC where its family has one, so a reconnect finds that band only
  pairedAt: number | null         // when the band was last paired: Home reconnects on every pairing, even of the same band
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
  // Sleep screen (lib/sleep/alarm.ts): the wake-up alarm and bedtime reminder set
  // on THIS phone (an alarm belongs to the phone, not the account).
  sleepAlarm: SleepAlarm | null
  bedtimeReminder: { hour: number; minute: number } | null
  setSleepAlarm: (a: SleepAlarm | null) => void
  setBedtimeReminder: (r: { hour: number; minute: number } | null) => void
  setNotif: (patch: Partial<Pick<SettingsState, 'notifPush' | 'notifSound' | 'notifMedReminders' | 'notifHigh' | 'notifMedium' | 'notifLow'>>) => void
  setLanguage: (l: Language) => void
  setLargeText: (v: boolean) => void
  setHighContrast: (v: boolean) => void
  setVoiceGuidance: (v: boolean) => void
  setVisualAlerts: (v: boolean) => void
  setSimulationMode: (v: boolean) => void
  setPairedBand: (name: string | null, kind?: BandKind, id?: string | null) => void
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
      pairedBandKind: null,
      pairedBandId: null,
      pairedAt: null,
      myHealthMode: false,
      notifPush: true,
      notifSound: true,
      notifMedReminders: true,
      notifHigh: true,
      notifMedium: true,
      notifLow: false,
      sleepAlarm: null,
      bedtimeReminder: null,
      setSleepAlarm: (sleepAlarm) => set({ sleepAlarm }),
      setBedtimeReminder: (bedtimeReminder) => set({ bedtimeReminder }),
      setNotif: (patch) => set(patch),
      setLanguage: (language) => set({ language }),
      setLargeText: (largeText) => set({ largeText }),
      setHighContrast: (highContrast) => set({ highContrast }),
      setVoiceGuidance: (voiceGuidance) => set({ voiceGuidance }),
      setVisualAlerts: (visualAlerts) => set({ visualAlerts }),
      setSimulationMode: (simulationMode) => set({ simulationMode }),
      setPairedBand: (pairedBand, pairedBandKind = 'h59', pairedBandId = null) =>
        set({
          pairedBand,
          pairedBandKind: pairedBand ? pairedBandKind : null,
          pairedBandId: pairedBand ? pairedBandId : null,
          pairedAt: pairedBand ? Date.now() : null,
        }),
      setMyHealthMode: (myHealthMode) => set({ myHealthMode }),
    }),
    { name: 'vitala-settings', storage: createJSONStorage(() => storage) }
  )
)

export default useSettingsStore
