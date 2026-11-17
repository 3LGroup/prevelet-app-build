/**
 * Visual alert style — Profile → Accessibility (File 01 §08).
 *
 *   standard   · the usual alert (sound / vibration as the person chose)
 *   highlight  · a steady, high-visibility highlight — NO flashing. The safe
 *                alternative for anyone sensitive to flashing light.
 *   flash      · a flashing border, opt-in only, after a photosensitivity
 *                warning.
 *
 * Storage. "Flash" is the existing `settingsStore.visualAlerts` flag — the
 * fall check (FallCheckModal) and caregiver AlertPopup already flash on it —
 * so there is one switch for flashing, not two. "Highlight" is new and lives
 * in this small persisted store (on this device, like the other display
 * settings).
 *
 * INTEGRATION POINT for whoever renders medication alerts: read
 * `useVisualAlertMode()` (or `getVisualAlertMode()` outside React) and
 *   'flash'     → <FlashingOverlay active color={…} />
 *   'highlight' → a steady accent border / tinted edge, never animated
 *   'standard'  → nothing extra.
 */
import { Platform } from 'react-native'
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useSettingsStore } from '../../stores/settingsStore'

export type VisualAlertMode = 'standard' | 'highlight' | 'flash'

const isBrowser = typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
const storage: StateStorage = {
  getItem: async (n) => (Platform.OS === 'web' ? (isBrowser ? window.localStorage.getItem(n) : null) : AsyncStorage.getItem(n)),
  setItem: async (n, v) => { if (Platform.OS === 'web') { if (isBrowser) window.localStorage.setItem(n, v) } else await AsyncStorage.setItem(n, v) },
  removeItem: async (n) => { if (Platform.OS === 'web') { if (isBrowser) window.localStorage.removeItem(n) } else await AsyncStorage.removeItem(n) },
}

interface AlertStyleState {
  /** Steady highlight instead of flashing. Ignored while flashing is on. */
  highlightAlerts: boolean
  setHighlightAlerts: (v: boolean) => void
}

export const useAlertStyleStore = create<AlertStyleState>()(
  persist(
    (set) => ({
      highlightAlerts: false,
      setHighlightAlerts: (highlightAlerts) => set({ highlightAlerts }),
    }),
    { name: 'prevelet-alert-style', storage: createJSONStorage(() => storage) },
  ),
)

function resolve(flash: boolean, highlight: boolean): VisualAlertMode {
  return flash ? 'flash' : highlight ? 'highlight' : 'standard'
}

/** The current mode, for React components. */
export function useVisualAlertMode(): VisualAlertMode {
  const flash = useSettingsStore((s) => s.visualAlerts)
  const highlight = useAlertStyleStore((s) => s.highlightAlerts)
  return resolve(flash, highlight)
}

/** The current mode, outside React (notification handlers, services). */
export function getVisualAlertMode(): VisualAlertMode {
  return resolve(useSettingsStore.getState().visualAlerts, useAlertStyleStore.getState().highlightAlerts)
}

/** Set the mode. Callers show the photosensitivity warning BEFORE 'flash'. */
export function setVisualAlertMode(mode: VisualAlertMode): void {
  useSettingsStore.getState().setVisualAlerts(mode === 'flash')
  useAlertStyleStore.getState().setHighlightAlerts(mode === 'highlight')
}
