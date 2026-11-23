/**
 * The caregiver Notifications tab's per-phone memory (founder's caregiver
 * handoff, 23 Nov 2026): the person last chosen in the filter, which items
 * have been opened (unread dots), and which Regular items were deleted with a
 * swipe. Kept on the phone: care_activity and alerts are shared, append-only
 * records, so deleting a notification hides it here and never erases history.
 */
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import { capMap } from '../lib/caregiverInbox'

const isBrowser = typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
const storage: StateStorage = {
  getItem: async (n) => (Platform.OS === 'web' ? (isBrowser ? window.localStorage.getItem(n) : null) : AsyncStorage.getItem(n)),
  setItem: async (n, v) => { if (Platform.OS === 'web') { if (isBrowser) window.localStorage.setItem(n, v) } else await AsyncStorage.setItem(n, v) },
  removeItem: async (n) => { if (Platform.OS === 'web') { if (isBrowser) window.localStorage.removeItem(n) } else await AsyncStorage.removeItem(n) },
}

interface InboxState {
  personId: string | null
  /** When this phone started keeping read state: older items count as read. */
  readSince: string | null
  read: Record<string, number>
  hidden: Record<string, number>
  setPerson: (id: string) => void
  startReading: () => void
  markRead: (key: string) => void
  hide: (key: string) => void
}

export const useInboxStore = create<InboxState>()(
  persist(
    (set, get) => ({
      personId: null,
      readSince: null,
      read: {},
      hidden: {},
      setPerson: (id) => set({ personId: id }),
      startReading: () => { if (!get().readSince) set({ readSince: new Date().toISOString() }) },
      markRead: (key) => { if (!get().read[key]) set({ read: capMap({ ...get().read, [key]: Date.now() }) }) },
      hide: (key) => set({ hidden: capMap({ ...get().hidden, [key]: Date.now() }) }),
    }),
    { name: 'prevelet-caregiver-inbox', storage: createJSONStorage(() => storage) },
  ),
)
