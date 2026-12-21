/**
 * The workout being recorded on this phone (founder's workout PDF, 21 Dec 2026, pages 3-5).
 * Kept on the phone so the timer keeps running when the person leaves the screen or the app
 * closes: the time is worked out from the saved moments, never counted by a running clock.
 * One recording at a time; nothing reaches the server until Save Workout.
 */
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import {
  pauseWorkout, resumeWorkout, startWorkout, type ActiveWorkout, type WorkoutKind,
} from '../lib/workouts/workouts'

const isBrowser = typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
const storage: StateStorage = {
  getItem: async (n) => (Platform.OS === 'web' ? (isBrowser ? window.localStorage.getItem(n) : null) : AsyncStorage.getItem(n)),
  setItem: async (n, v) => { if (Platform.OS === 'web') { if (isBrowser) window.localStorage.setItem(n, v) } else await AsyncStorage.setItem(n, v) },
  removeItem: async (n) => { if (Platform.OS === 'web') { if (isBrowser) window.localStorage.removeItem(n) } else await AsyncStorage.removeItem(n) },
}

interface WorkoutState {
  active: ActiveWorkout | null
  /** Starts a recording unless one is already running ("prevent duplicate starts"). */
  start: (patientId: string, kind: WorkoutKind, customName: string | null) => boolean
  pause: () => void
  resume: () => void
  clear: () => void
}

export const useWorkoutStore = create<WorkoutState>()(
  persist(
    (set, get) => ({
      active: null,
      start: (patientId, kind, customName) => {
        if (get().active) return false
        set({ active: startWorkout(patientId, kind, customName) })
        return true
      },
      pause: () => { const a = get().active; if (a) set({ active: pauseWorkout(a) }) },
      resume: () => { const a = get().active; if (a) set({ active: resumeWorkout(a) }) },
      clear: () => set({ active: null }),
    }),
    { name: 'prevelet-workout', storage: createJSONStorage(() => storage), partialize: (s) => ({ active: s.active }) },
  ),
)
