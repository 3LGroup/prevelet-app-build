import { create } from 'zustand'
import { createJSONStorage, persist, StateStorage } from 'zustand/middleware'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import { supabase, clearSupabaseStorage } from '../lib/supabase'
import type { Profile, Patient, UserRole } from '../types/database'
import { t } from '../lib/i18n'
import { useSettingsStore } from './settingsStore'

/**
 * Supabase Auth returns English messages. Show the common ones in the app
 * language; anything else passes through unchanged.
 */
const AUTH_MESSAGE_KEY: Record<string, string> = {
  'Invalid login credentials': 'common.authInvalidCredentials',
  'Email not confirmed': 'common.authEmailNotConfirmed',
  'User already registered': 'common.authAlreadyRegistered',
}
const authMessage = (m: string) => (AUTH_MESSAGE_KEY[m] ? t(AUTH_MESSAGE_KEY[m]) : m)

// Check if we're running in a browser environment
const isBrowser = typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'

// Custom storage adapter for Zustand - uses AsyncStorage (no 2KB limit)
const appStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    if (Platform.OS === 'web') {
      if (isBrowser) {
        return window.localStorage.getItem(name)
      }
      return null
    }
    return AsyncStorage.getItem(name)
  },
  setItem: async (name: string, value: string): Promise<void> => {
    if (Platform.OS === 'web') {
      if (isBrowser) {
        window.localStorage.setItem(name, value)
      }
      return
    }
    await AsyncStorage.setItem(name, value)
  },
  removeItem: async (name: string): Promise<void> => {
    if (Platform.OS === 'web') {
      if (isBrowser) {
        window.localStorage.removeItem(name)
      }
      return
    }
    await AsyncStorage.removeItem(name)
  },
}

/**
 * Whether the person's own patient record is known. Only 'none' — the database
 * answered "no row" — means setup is unfinished; 'error' (a failed or slow
 * request) must never send an existing patient back to onboarding.
 */
export type PatientState = 'unknown' | 'ok' | 'none' | 'error'

/** Load the person's own health record, retrying a slow or failed request. */
async function loadOwnPatient(userId: string): Promise<{ state: Exclude<PatientState, 'unknown'>; patient: Patient | null }> {
  for (const ms of [3000, 8000]) {
    const res = await Promise.race([
      Promise.resolve(supabase.from('patients').select('*').eq('profile_id', userId).maybeSingle()),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
    ]).catch(() => null)
    if (res && !res.error) return res.data ? { state: 'ok', patient: res.data as Patient } : { state: 'none', patient: null }
    console.warn('[Auth] patient record not loaded yet', res?.error?.message ?? 'timeout')
  }
  return { state: 'error', patient: null }
}

interface AuthState {
  // State
  // phoneConfirmed: the account's phone is verified by SMS code (lib/phone.ts).
  user: { id: string; email: string; phoneConfirmed?: boolean } | null
  profile: Profile | null
  patient: Patient | null
  patientState: PatientState
  isLoading: boolean
  isInitialized: boolean
  isInitializing: boolean
  error: string | null

  // Actions
  initialize: () => Promise<void>
  signIn: (email: string, password: string) => Promise<{ error?: string }>
  signUp: (email: string, password: string, name: string) => Promise<{ error?: string }>
  signOut: () => Promise<void>
  setRole: (role: UserRole) => Promise<{ error?: string }>
  fetchProfile: () => Promise<void>
  fetchPatient: () => Promise<void>
  markPhoneConfirmed: () => void
  clearError: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      // Initial state
      // NOTE: isLoading starts as false - AuthGuard handles the loading state
      // based on hasHydrated and isInitialized
      user: null,
      profile: null,
      patient: null,
      patientState: 'unknown' as PatientState,
      isLoading: false,
      isInitialized: false,
      isInitializing: false,
      error: null,

      // Initialize auth state from Supabase session
      // IMPORTANT: Supabase is the source of truth for authentication.
      // Zustand may have stale user/profile data from a previous session.
      // We MUST sync Zustand state with Supabase session on every init.
      initialize: async () => {
        // Prevent concurrent initialization
        if (get().isInitializing || get().isInitialized) {
          console.log('[Auth] Skipping init - already initializing or initialized')
          return
        }

        console.log('[Auth] Starting initialization...')
        set({ isLoading: true, isInitializing: true })

        // Helper to add timeout to any thenable (Promise or Supabase query)
        const withTimeout = async <T>(
          thenable: PromiseLike<T>,
          ms: number,
          name: string
        ): Promise<T | null> => {
          try {
            return await Promise.race([
              Promise.resolve(thenable),
              new Promise<null>((resolve) =>
                setTimeout(() => {
                  console.warn(`[Auth] ${name} timed out after ${ms}ms`)
                  resolve(null)
                }, ms)
              ),
            ])
          } catch (error) {
            console.warn(`[Auth] ${name} failed:`, error)
            return null
          }
        }

        try {
          // STEP 1: Get session from Supabase (3 second timeout)
          // getSession reads from local storage first, so it should be fast
          console.log('[Auth] Getting session from Supabase...')
          let sessionResult = await withTimeout(supabase.auth.getSession(), 3000, 'getSession')
          // A slow check (busy phone, weak network, a token being refreshed) is
          // NOT a sign-out. This used to wipe the saved sign-in after 3 s, which
          // logged people out on a slow start. Wait longer, then keep it.
          if (!sessionResult) sessionResult = await withTimeout(supabase.auth.getSession(), 10000, 'getSession (retry)')
          if (!sessionResult) {
            console.warn('[Auth] Session check is slow - keeping the saved sign-in')
            return
          }
          if (sessionResult.error) {
            // Only a sign-in the server rejected (revoked / expired refresh
            // token) really ends the session; a network error does not.
            const msg = sessionResult.error.message || ''
            if (/refresh token|invalid|not found|expired/i.test(msg)) {
              console.warn('[Auth] Session rejected - signing out:', msg)
              clearSupabaseStorage().catch(() => {})
              set({ user: null, profile: null, patient: null, patientState: 'unknown', error: null })
            } else {
              console.warn('[Auth] Session check failed - keeping the saved sign-in:', msg)
            }
            return
          }

          const session = sessionResult.data.session

          // STEP 2: Sync Zustand with Supabase session
          if (session?.user) {
            console.log('[Auth] Valid session found for:', session.user.email)

            // Update user immediately
            set({
              user: {
                id: session.user.id,
                email: session.user.email || '',
                phoneConfirmed: !!session.user.phone_confirmed_at,
              },
            })

            // Fetch profile with timeout (2 seconds)
            const profileQuery = () => supabase.from('profiles').select('*').eq('id', session.user.id).single()
            let profileResult = await withTimeout(profileQuery(), 2000, 'fetchProfile')
            // Slow ≠ missing: a missing profile sends the person to the role picker.
            if (!profileResult || profileResult.error) profileResult = await withTimeout(profileQuery(), 8000, 'fetchProfile (retry)')

            if (profileResult?.data && !profileResult.error) {
              set({ profile: profileResult.data })

              // Their own health record, if any — a patient's, or a caregiver's
              // who started My Health (lib/role.ts). 2 s timeout.
              {
                // A slow or failed request is not "no record": it used to read as
                // an unfinished setup, and AuthGuard sent the person to onboarding
                // and then on to bracelet pairing.
                const own = await loadOwnPatient(session.user.id)
                set(own.patient ? { patient: own.patient, patientState: own.state } : { patientState: own.state })
              }
            } else {
              console.warn('[Auth] Could not fetch profile, user may need to re-login')
            }
          } else {
            // No valid session - clear any stale Zustand data
            console.log('[Auth] No valid session - clearing stale state')
            set({ user: null, profile: null, patient: null, patientState: 'unknown' })
          }
        } catch (error: any) {
          // Unexpected failure: keep the saved sign-in rather than logging the
          // person out; the next start (or the next request) recovers.
          console.error('[Auth] Failed to initialize:', error)
        } finally {
          console.log('[Auth] Initialization complete')
          set({ isLoading: false, isInitialized: true, isInitializing: false })
        }
      },

      // Sign in with email/password
      signIn: async (email, password) => {
        // Helper to add timeout to any thenable
        const withTimeout = async <T>(thenable: PromiseLike<T>, ms: number): Promise<T | null> => {
          try {
            return await Promise.race([
              Promise.resolve(thenable),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
            ])
          } catch {
            return null
          }
        }

        try {
          set({ isLoading: true, error: null })

          // Sign in with 10 second timeout
          const signInResult = await withTimeout(
            supabase.auth.signInWithPassword({ email, password }),
            10000
          )

          if (!signInResult) {
            set({ error: t('common.signInTimedOut') })
            return { error: t('common.signInTimedOut') }
          }

          if (signInResult.error) {
            set({ error: authMessage(signInResult.error.message) })
            return { error: authMessage(signInResult.error.message) }
          }

          const data = signInResult.data
          if (data.user) {
            set({
              user: {
                id: data.user.id,
                email: data.user.email || '',
                phoneConfirmed: !!data.user.phone_confirmed_at,
              },
            })

            // Fetch profile with timeout (2 seconds per attempt, max 2 attempts)
            for (let attempt = 0; attempt < 2; attempt++) {
              const result = await withTimeout(
                supabase.from('profiles').select('*').eq('id', data.user.id).single(),
                2000
              )

              if (result?.data && !result.error) {
                set({ profile: result.data })
                break
              }
              if (attempt < 1) {
                await new Promise(resolve => setTimeout(resolve, 300))
              }
            }

            // Their own health record, if any (patient, or a caregiver's My Health).
            {
              const own = await loadOwnPatient(data.user.id)
              set(own.patient ? { patient: own.patient, patientState: own.state } : { patientState: own.state })
            }
          }

          return {}
        } catch (error) {
          const message = error instanceof Error ? error.message : t('common.failedToSignIn')
          console.error('[Auth] Sign in error:', message)
          set({ error: message })
          return { error: message }
        } finally {
          set({ isLoading: false })
        }
      },

      // Sign up with email/password
      // Uses Supabase auth metadata for display_name (standard practice)
      signUp: async (email, password, name) => {
        // Helper to add timeout to any thenable
        const withTimeout = async <T>(thenable: PromiseLike<T>, ms: number): Promise<T | null> => {
          try {
            return await Promise.race([
              Promise.resolve(thenable),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
            ])
          } catch {
            return null
          }
        }

        try {
          set({ isLoading: true, error: null })

          // Sign up with 10 second timeout
          const signUpResult = await withTimeout(
            supabase.auth.signUp({
              email,
              password,
              options: {
                data: {
                  display_name: name,
                },
              },
            }),
            10000
          )

          if (!signUpResult) {
            set({ error: t('common.signUpTimedOut') })
            return { error: t('common.signUpTimedOut') }
          }

          if (signUpResult.error) {
            set({ error: authMessage(signUpResult.error.message) })
            return { error: authMessage(signUpResult.error.message) }
          }

          const data = signUpResult.data
          if (data.user) {
            set({
              user: {
                id: data.user.id,
                email: data.user.email || '',
                phoneConfirmed: !!data.user.phone_confirmed_at,
              },
            })

            // Poll for profile creation (trigger may take time)
            // Max 4 attempts with 500ms delay, 2s timeout per attempt
            let profileFetched = false
            for (let attempt = 0; attempt < 4; attempt++) {
              await new Promise(resolve => setTimeout(resolve, 500))

              const result = await withTimeout(
                supabase.from('profiles').select('*').eq('id', data.user.id).maybeSingle(),
                2000
              )

              if (result?.data && !result.error) {
                set({ profile: result.data })
                profileFetched = true
                console.log('[Auth] Profile created after', attempt + 1, 'attempts')
                break
              }
            }

            if (!profileFetched) {
              console.error('[Auth] Profile was not created by trigger')
              set({ error: t('common.accountCreatedProfileFailed') })
              return { error: t('common.profileSetupFailed') }
            }
          }

          return {}
        } catch (error) {
          const message = error instanceof Error ? error.message : t('common.failedToSignUp')
          console.error('[Auth] Sign up error:', message)
          set({ error: message })
          return { error: message }
        } finally {
          set({ isLoading: false })
        }
      },

      // Sign out
      signOut: async () => {
        try {
          set({ isLoading: true })

          // Try Supabase signOut with 3 second timeout
          const signOutPromise = supabase.auth.signOut()
          const timeoutPromise = new Promise<{ error: null }>((resolve) =>
            setTimeout(() => resolve({ error: null }), 3000)
          )
          await Promise.race([signOutPromise, timeoutPromise])
        } catch (error) {
          console.error('[Auth] Failed to sign out:', error)
        } finally {
          // Always clear state and storage (don't await storage clear)
          clearSupabaseStorage().catch(() => {})
          useSettingsStore.getState().setMyHealthMode(false)
          set({
            user: null,
            profile: null,
            patient: null,
            patientState: 'unknown',
            error: null,
            isInitialized: false,
            isInitializing: false,
            isLoading: false,
          })
        }
      },

      // Set user role during onboarding
      setRole: async (role) => {
        // Helper to add timeout to any thenable
        const withTimeout = async <T>(thenable: PromiseLike<T>, ms: number): Promise<T | null> => {
          try {
            return await Promise.race([
              Promise.resolve(thenable),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
            ])
          } catch {
            return null
          }
        }

        try {
          set({ isLoading: true })
          const user = get().user
          if (!user) {
            console.error('[Auth] setRole: No user found')
            return { error: t('common.notAuthenticated') }
          }

          console.log('[Auth] Setting role to:', role, 'for user:', user.id)

          // Verify profile exists (3 second timeout)
          const profileCheck = await withTimeout(
            supabase.from('profiles').select('id').eq('id', user.id).maybeSingle(),
            3000
          )

          if (!profileCheck?.data) {
            console.error('[Auth] Profile does not exist, cannot set role')
            return { error: t('common.profileNotFound') }
          }

          // Update role (3 second timeout)
          const updateResult = await withTimeout(
            supabase.from('profiles').update({ role }).eq('id', user.id),
            3000
          )

          if (!updateResult || updateResult.error) {
            console.error('[Auth] Failed to update profile role:', updateResult?.error)
            return { error: updateResult?.error?.message || t('common.failedToUpdateRole') }
          }

          // Optimistically reflect the new role in local state IMMEDIATELY. The DB
          // update above succeeded, so the role is authoritative — navigation must
          // not depend on the re-fetch below (which can time out on slow networks
          // and would otherwise leave role=null, bouncing the user back to the
          // role-selection screen until they sign out and back in).
          {
            const current = get().profile
            if (current) set({ profile: { ...current, role } })
          }

          // Best-effort refetch for any other server-side fields (merge, keep role).
          const profileResult = await withTimeout(
            supabase.from('profiles').select('*').eq('id', user.id).single(),
            5000
          )
          if (profileResult?.data) {
            set({ profile: { ...profileResult.data, role: profileResult.data.role ?? role } })
          }
          console.log('[Auth] Profile updated, role is now:', get().profile?.role)

          // If patient, create patient record
          if (role === 'patient') {
            console.log('[Auth] Creating patient record...')

            // Check if patient already exists (2 second timeout)
            const existingCheck = await withTimeout(
              supabase.from('patients').select('id').eq('profile_id', user.id).maybeSingle(),
              2000
            )

            if (existingCheck?.data) {
              console.log('[Auth] Patient record already exists:', existingCheck.data.id)
            } else {
              // Create patient (3 second timeout)
              const createResult = await withTimeout(
                supabase.from('patients').insert({
                  profile_id: user.id,
                  chronic_illnesses: [],
                  medications: [],
                  blood_thinner: false,
                  dialysis: false,
                  risk_tier: 'low',
                  monitoring_tier: 1, // Default to Weekly (Tier 1)
                  state: 'active',
                  check_in_streak: 0,
                }).select().single(),
                3000
              )

              if (!createResult?.data) {
                console.error('[Auth] Failed to create patient')
                return { error: t('common.failedToCreatePatient') }
              }

              console.log('[Auth] Patient record created:', createResult.data.id)
            }

            const own = await loadOwnPatient(user.id)
            set(own.patient ? { patient: own.patient, patientState: own.state } : { patientState: own.state })
            console.log('[Auth] Patient fetched:', get().patient?.id)
          }

          return {}
        } catch (error) {
          const message = error instanceof Error ? error.message : t('common.failedToSetRole')
          console.error('[Auth] setRole error:', message)
          return { error: message }
        } finally {
          set({ isLoading: false })
        }
      },

      // The phone was just verified by SMS code (app/onboarding/phone.tsx).
      markPhoneConfirmed: () => {
        const user = get().user
        if (user) set({ user: { ...user, phoneConfirmed: true } })
      },

      // Fetch user profile
      fetchProfile: async () => {
        try {
          const user = get().user
          if (!user) return

          const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .single()

          if (error) {
            console.error('Failed to fetch profile:', error)
            return
          }

          set({ profile: data })
        } catch (error) {
          console.error('Failed to fetch profile:', error)
        }
      },

      // Fetch patient data (for patient role)
      fetchPatient: async () => {
        try {
          const user = get().user
          if (!user) return

          // Use maybeSingle() - patient may not exist yet for new users
          const { data, error } = await supabase
            .from('patients')
            .select('*')
            .eq('profile_id', user.id)
            .maybeSingle()

          if (error) {
            console.warn('Failed to fetch patient:', error.message)
            if (!get().patient) set({ patientState: 'error' })
            return
          }

          // data can be null if patient doesn't exist yet
          set({ patient: data, patientState: data ? 'ok' : 'none' })
        } catch (error) {
          console.warn('Failed to fetch patient:', error)
          if (!get().patient) set({ patientState: 'error' })
        }
      },

      // Clear error
      clearError: () => set({ error: null }),
    }),
    {
      name: 'vitala-auth-v2',
      storage: createJSONStorage(() => appStorage),
      partialize: (state) => ({
        // Only persist essential data - patient is fetched on initialize()
        user: state.user,
        profile: state.profile,
        // Don't persist patient - it will be fetched on initialize()
      }),
      onRehydrateStorage: () => (state, error) => {
        if (error) {
          console.error('[Auth] Hydration error:', error)
        } else if (state) {
          console.log('[Auth] Hydrated from storage, user:', state.user?.email || 'none')
        }
      },
    }
  )
)

// Listen for auth state changes
// NOTE: This handles external auth changes (e.g., token refresh, session expiry)
// The signIn/signUp functions handle their own state updates to avoid race conditions
supabase.auth.onAuthStateChange(async (event, session) => {
  const store = useAuthStore.getState()

  console.log('[Auth] onAuthStateChange:', event)

  if (event === 'SIGNED_OUT') {
    // Only handle SIGNED_OUT to clear state when session expires externally
    useAuthStore.setState({
      user: null,
      profile: null,
      patient: null,
      patientState: 'unknown',
      isInitialized: false,
      isInitializing: false,
    })
  } else if (event === 'TOKEN_REFRESHED' && session?.user) {
    // Token refreshed - update user data if needed
    const currentUser = store.user
    if (currentUser?.id !== session.user.id) {
      // Different user - this shouldn't happen, but handle it
      console.warn('[Auth] Token refreshed for different user, clearing state')
      useAuthStore.setState({
        user: null,
        profile: null,
        patient: null,
        patientState: 'unknown',
        isInitialized: false,
        isInitializing: false,
      })
    }
  }
  // NOTE: SIGNED_IN is NOT handled here to avoid race conditions with signIn/signUp
  // Those functions handle their own state updates
})

export default useAuthStore
