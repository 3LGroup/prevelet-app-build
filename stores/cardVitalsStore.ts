/**
 * The 4 vitals a caregiver sees on each person's card on caregiver Home (founder, 25 Nov 2026:
 * "I don't have a customization option to change what 4 vitals appear for me under the
 * person's card"). The caregiver's own choice, per person, kept on this phone; with no choice,
 * the card shows the person's own Home vitals as before.
 */
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import type { HomeVitalKey } from '../lib/homeVitals'

const isBrowser = typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
const storage: StateStorage = {
  getItem: async (n) => (Platform.OS === 'web' ? (isBrowser ? window.localStorage.getItem(n) : null) : AsyncStorage.getItem(n)),
  setItem: async (n, v) => { if (Platform.OS === 'web') { if (isBrowser) window.localStorage.setItem(n, v) } else await AsyncStorage.setItem(n, v) },
  removeItem: async (n) => { if (Platform.OS === 'web') { if (isBrowser) window.localStorage.removeItem(n) } else await AsyncStorage.removeItem(n) },
}

interface CardVitalsState {
  byPerson: Record<string, HomeVitalKey[]>
  setFor: (patientId: string, vitals: HomeVitalKey[]) => void
}

export const useCardVitalsStore = create<CardVitalsState>()(
  persist(
    (set) => ({
      byPerson: {},
      setFor: (patientId, vitals) => set((s) => ({ byPerson: { ...s.byPerson, [patientId]: vitals } })),
    }),
    { name: 'prevelet-card-vitals', storage: createJSONStorage(() => storage) },
  ),
)

export default useCardVitalsStore
