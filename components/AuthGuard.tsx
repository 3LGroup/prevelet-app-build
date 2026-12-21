import React, { useEffect, useState, useRef } from 'react'
import { Linking } from 'react-native'
import { router, useSegments, useRootNavigationState } from 'expo-router'
import { useAuthStore } from '../stores/authStore'
import { useSettingsStore } from '../stores/settingsStore'
import { useInboxStore } from '../stores/inboxStore'
import { activeRole, getActiveRole } from '../lib/role'
import { BrandSplash } from './brand/BrandSplash'
import { notificationService } from '../services/notifications'
import { LANG, applyLanguage, hasLocalLanguageChoice } from '../lib/locale'
import { supabase } from '../lib/supabase'
import { recordAttendance } from '../lib/reminders/api'
import { switchToPerson } from '../lib/my-health'
import { leaveOnboarding } from '../lib/plans'
import { needsPhoneVerification } from '../lib/phone'
import { checkLegal, useLegalStore } from '../lib/legal'
import { REVIEW_COMPLETION_KINDS, reviewResultHref } from '../lib/review/links'

interface AuthGuardProps {
  children: React.ReactNode
}

// Check if patient has completed their profile setup
const isPatientSetupComplete = (patient: any): boolean => {
  if (!patient) return false
  return !!(patient.date_of_birth && patient.mobility_status && patient.cognitive_status)
}

export function AuthGuard({ children }: AuthGuardProps) {
  const { user, profile, patient, patientState, isLoading, isInitialized, initialize } = useAuthStore()
  const myHealthMode = useSettingsStore((s) => s.myHealthMode)
  const segments = useSegments()
  const navigationState = useRootNavigationState()
  const [hasHydrated, setHasHydrated] = useState(false)
  // Agreed to the current Terms and Privacy Policy? (lib/legal.ts; 'unknown' until checked)
  const legalStatus = useLegalStore((s) => (s.userId === user?.id ? s.status : 'unknown'))

  // Wait for Zustand to hydrate from storage
  useEffect(() => {
    const unsub = useAuthStore.persist.onFinishHydration(() => {
      console.log('[AuthGuard] Hydration finished')
      setHasHydrated(true)
    })

    // Check if already hydrated
    if (useAuthStore.persist.hasHydrated()) {
      console.log('[AuthGuard] Already hydrated')
      setHasHydrated(true)
    }

    // Fallback: If hydration hasn't happened after 2 seconds, force it
    // AsyncStorage should be fast - if it's not responding, proceed anyway
    const hydrationTimeout = setTimeout(() => {
      if (!hasHydrated) {
        console.warn('[AuthGuard] Hydration timeout - forcing hydrated state')
        setHasHydrated(true)
      }
    }, 2000)

    return () => {
      unsub()
      clearTimeout(hydrationTimeout)
    }
  }, [hasHydrated])

  // Initialize auth after hydration
  useEffect(() => {
    if (hasHydrated && !isInitialized) {
      console.log('[AuthGuard] Calling initialize()')
      initialize()
    }
  }, [hasHydrated, isInitialized, initialize])

  // Register this device for push notifications once, after the user is known.
  const pushRegistered = useRef(false)
  useEffect(() => {
    if (user?.id && !pushRegistered.current) {
      pushRegistered.current = true
      notificationService.setupFallCategory().catch(() => {})
      notificationService.setupPushCategories().catch(() => {})
      notificationService.registerAndSave(user.id).catch(() => {})
    }
  }, [user?.id])

  // The language saved on the account follows the person to a NEW device —
  // one where no language was ever chosen. Checked once per launch, before
  // anything is applied: a choice made on this device always wins (the cached
  // profile can lag the server right after a switch).
  const languageSynced = useRef(false)
  const deviceHasChoice = useRef(hasLocalLanguageChoice())
  useEffect(() => {
    const saved = profile?.language
    if (!saved || languageSynced.current) return
    languageSynced.current = true
    if (!deviceHasChoice.current && saved !== LANG) applyLanguage(saved).catch(() => {})
  }, [profile?.language])

  // Server pushes are written in profiles.language. An account that never
  // chose one (most caregivers) gets this device's language, so its pushes
  // match the app instead of falling back to English.
  const languageSaved = useRef(false)
  useEffect(() => {
    if (!user?.id || !profile || profile.language || languageSaved.current) return
    languageSaved.current = true
    supabase.from('profiles').update({ language: LANG }).eq('id', user.id).then(() => {}, () => {})
  }, [user?.id, profile])

  // Tapping a notification opens the screen it is about. A push NEVER confirms
  // anything by itself (File 04: no one-tap lock-screen confirmation) — it
  // only brings the person to the in-app entry. The exceptions are the
  // approved action buttons on server pushes (V1 copy): HELP "Acknowledge" /
  // "Call" and appointment attendance "Yes / No / Rescheduled". The fall
  // check's own buttons are handled by useFallCheck.
  useEffect(() => {
    const openPatient = (patientId?: string) => {
      if (!patientId) return
      // A caregiver notice opens the caregiver side, even from My Health.
      if (getActiveRole() !== 'caregiver') { switchToPerson(patientId); return }
      router.push(`/patient/${patientId}` as any)
    }
    const route = (data: Record<string, any> | undefined) => {
      if (!data) return
      const role = useAuthStore.getState().profile?.role
      if (typeof data.url === 'string' && data.url.startsWith('/')) { router.push(data.url as any); return }
      // Server outbox pushes (supabase/functions/_shared/outbox.ts).
      if (typeof data.kind === 'string') {
        const kind: string = data.kind
        if (kind === 'help_request') {
          router.navigate('/(caregiver)/notifications?view=alerts' as any); return
        }
        // A Regular notice the caregiver chose to get on the phone: that person's Regular tab.
        if (kind === 'care_update') {
          if (typeof data.patientId === 'string') useInboxStore.getState().setPerson(data.patientId)
          router.navigate('/(caregiver)/notifications' as any); return
        }
        // Monthly Health Review V1.0: the completion notice opens the stored result (13.05,
        // deep_link COMPLETED_REVIEW_RESULTS); RLS checks the reader still has access on open.
        if (REVIEW_COMPLETION_KINDS.has(kind) && typeof data.reviewId === 'string') {
          const own = useAuthStore.getState().patient?.id === data.patientId
          if (own && getActiveRole() === 'caregiver') useSettingsStore.getState().setMyHealthMode(true)
          router.push(reviewResultHref(data.reviewId, own ? null : data.patientId) as any); return
        }
        if (kind === 'review_open') {
          if (getActiveRole() === 'caregiver') useSettingsStore.getState().setMyHealthMode(true)
          router.navigate('/(patient)/checkin' as any); return
        }
        if (kind === 'caregiver_removed' || kind.startsWith('help_') || kind === 'caregiver_connected') {
          router.push('/notifications' as any); return
        }
        // About someone I care for → their dashboard; about me → my Home / screen.
        const aboutMe = useAuthStore.getState().patient?.id === data.patientId
        if (aboutMe && getActiveRole() === 'caregiver') useSettingsStore.getState().setMyHealthMode(true)
        if (!aboutMe && role === 'caregiver') { openPatient(data.patientId); return }
        if (kind.startsWith('appt_') && data.reminderId) { router.push(`/reminder/${data.reminderId}` as any); return }
        if (kind === 'monthly_review') { router.push('/checkins/monthly' as any); return }
        if (kind === 'membership_ending') { router.push('/account/subscription' as any); return }
        if (kind === 'task_due') { router.push('/tasks' as any); return }
        router.navigate('/(patient)' as any)
        return
      }
      switch (data.type) {
        case 'medication': case 'vital': case 'glucose': case 'data_gap': case 'medication_unconfirmed':
          if (role === 'caregiver' && data.patientId) openPatient(data.patientId)
          else if (role === 'patient') router.navigate('/(patient)' as any)
          break
        case 'reminder':
          if (role === 'patient') router.navigate('/(patient)/reminders' as any)
          break
        case 'fall_critical': case 'fall_need_help': case 'no_response': case 'health_update':
        case 'fall_escalated': case 'mt4_alert': case 'alert':
          if (role === 'caregiver') router.navigate('/(caregiver)/notifications?view=alerts' as any)
          break
      }
    }
    const act = async (action: string, data: Record<string, any> | undefined) => {
      if (!data) return
      // From a closed app the session may still be restoring: wait for it.
      await supabase.auth.getSession().catch(() => null)
      switch (action) {
        case 'ACKNOWLEDGE':
          if (data.alertId) await supabase.rpc('respond_to_alert', { p_alert_id: data.alertId, p_response: 'responding' }).then(() => {}, () => {})
          router.navigate('/(caregiver)/notifications?view=alerts' as any)
          return
        case 'CALL': {
          const { data: pt } = await supabase.from('patients').select('profile_id').eq('id', data.patientId).maybeSingle()
          const { data: pr } = pt?.profile_id
            ? await supabase.from('profiles').select('phone').eq('id', pt.profile_id).maybeSingle()
            : { data: null }
          const phone = (pr as any)?.phone?.replace(/[^\d+]/g, '')
          if (phone) Linking.openURL(`tel:${phone}`).catch(() => {})
          else router.navigate('/(caregiver)/notifications?view=alerts' as any)
          return
        }
        case 'ATTENDED': case 'MISSED': case 'RESCHEDULED': {
          const answer = action === 'ATTENDED' ? 'attended' : action === 'MISSED' ? 'missed' : 'rescheduled'
          if (data.reminderId) await recordAttendance(data.reminderId, answer)
          // Rescheduled: the patient adds the new date on the appointment.
          if (answer === 'rescheduled' && useAuthStore.getState().profile?.role === 'patient' && data.reminderId) {
            router.push(`/reminder/${data.reminderId}` as any)
          }
          return
        }
      }
    }
    const handled = new Set<string>()
    const handle = (r: any) => {
      const id = r?.notification?.request?.identifier
      if (id) { if (handled.has(id)) return; handled.add(id) }
      const action = r?.actionIdentifier
      const data = r?.notification?.request?.content?.data
      if (action && action !== 'expo.modules.notifications.actions.DEFAULT') { void act(action, data); return }
      route(data)
    }
    const sub = notificationService.addNotificationResponseListener(handle)
    // A button pressed while the app was closed launched it: handle that once.
    notificationService.getLastResponse().then((r) => {
      const a = r?.actionIdentifier
      if (a && ['ACKNOWLEDGE', 'CALL', 'ATTENDED', 'MISSED', 'RESCHEDULED'].includes(a)) handle(r)
    }).catch(() => {})
    return () => sub.remove()
  }, [])

  // Accounts from before the current Terms and Privacy Policy are asked once
  // (app/legal/accept.tsx). Checked once per sign-in; a failed lookup lets them in.
  useEffect(() => {
    if (!user?.id || !profile?.role) return
    const s = useLegalStore.getState()
    if (s.userId === user.id && s.status !== 'unknown') return
    checkLegal(user.id, user.email).catch(() => useLegalStore.getState().setStatus(user.id, 'ok'))
  }, [user?.id, profile?.role])

  // Handle navigation based on auth state
  useEffect(() => {
    if (!isInitialized || isLoading) return
    if (!navigationState?.key) return // Navigation not ready

    // The admin portal has its own sign-in and access check (components/admin/AdminGate),
    // and an admin needs no role, setup or patient record.
    if ((segments as string[])[0] === 'admin') return

    const inAuthGroup = segments[0] === '(auth)'
    const inOnboarding = segments[0] === 'onboarding'
    const onPlanScreen = inOnboarding && (segments as string[])[1] === 'plan'
    // Verify your phone: new accounts before the role picker; existing ones from Profile.
    const onPhoneScreen = inOnboarding && (segments as string[])[1] === 'phone'
    // Detail screens live at the root (they push over the tab bar), so each
    // role's screens are its group PLUS these — and the other role is sent home.
    const seg = (segments as string[])[0]
    const inPatientGroup = seg === '(patient)'
      || ['insights', 'care', 'medications', 'tasks', 'medical', 'reminder', 'checkins', 'account', 'vitals', 'activity', 'sleep', 'sleep-planner', 'workout'].includes(seg)
    const inCaregiverGroup = seg === '(caregiver)' || ['patient', 'person', 'care-reminders', 'clinical', 'thresholds'].includes(seg)
    // Records, Check-ins and All vitals are shared: a caregiver opens them from a patient's
    // dashboard with ?patientId=… to help (File 02 §5 / §11, useTargetPatient).
    const inShared = ['medical', 'checkins', 'vitals', 'activity', 'sleep', 'sleep-planner', 'medications', 'reminder', 'workout'].includes(seg)
    // The Bluetooth band probe (app/band-test): open without sign-in in development, and for any
    // signed-in account in every build (TestFlight testers open vitala://band-test). Diagnostics only.
    const inPublic = segments[0] === 'band-test' && (__DEV__ || !!user)

    // `/` (app/index.tsx) redirects by itself; acting here too stacked a
    // second Welcome screen underneath the first.
    const atIndex = (segments as string[]).length === 0

    if (!user) {
      // Not logged in — the brand board's Welcome screen (except public routes)
      if (!inAuthGroup && !inPublic && !atIndex) {
        router.replace('/(auth)/welcome')
      }
    } else if (inPublic) {
      // Logged in and on a public route - leave them there (don't bounce to a dashboard)
    } else if (!profile?.role) {
      // Logged in but no role - verify the phone first (when switched on), then onboarding
      if (needsPhoneVerification(user, profile)) {
        if (!onPhoneScreen) router.replace('/onboarding/phone' as any)
      } else if (!inOnboarding) {
        router.replace('/onboarding')
      }
    } else if (legalStatus === 'needed' && !inOnboarding) {
      // Agree to the updated Terms and Privacy Policy first (once).
      if (seg !== 'legal') router.replace('/legal/accept' as any)
    } else if (activeRole(profile.role, myHealthMode) === 'patient') {
      // Patient (or a caregiver in My Health) - check if setup is complete
      if (!patient && patientState !== 'none') {
        // The record hasn't loaded (slow or failed request). That is not an
        // unfinished setup — stay put; the retry below fills it in.
      } else if (!isPatientSetupComplete(patient)) {
        // Patient setup incomplete - redirect to setup (allow onboarding routes)
        if (!inOnboarding) {
          router.replace('/onboarding/patient-setup')
        }
      } else {
        // Setup just finished → pair the bracelet (the brand board's next
        // step). Signing in, or wandering into the wrong group → the dashboard.
        // The bracelet screens themselves are left alone.
        if (inOnboarding) {
          if (!onPlanScreen && !onPhoneScreen) leaveOnboarding('/bracelet/connect?onboarding=1')
        } else if (inAuthGroup || inCaregiverGroup) {
          router.replace('/(patient)')
        }
      }
    } else if (profile.role === 'caregiver') {
      // Caregiver (not in My Health) - redirect to caregiver dashboard
      if (inOnboarding) {
        if (!onPlanScreen && !onPhoneScreen) leaveOnboarding('/(caregiver)')
      } else if (inAuthGroup || (inPatientGroup && !inShared)) {
        router.replace('/(caregiver)')
      }
    }
  }, [user, profile, patient, patientState, myHealthMode, isLoading, isInitialized, segments, navigationState?.key, legalStatus])

  // A failed patient-record load is retried quietly rather than treated as "no record".
  useEffect(() => {
    if (patientState !== 'error' || !user) return
    const id = setTimeout(() => { useAuthStore.getState().fetchPatient() }, 4000)
    return () => clearTimeout(id)
  }, [patientState, user])

  // The brand splash, only while auth hydrates and initialises. Later waits (sign-in,
  // sign-up) keep the screen mounted under LaunchIntro, so a failed sign-up returns to
  // the filled form with its error.
  if (!hasHydrated || !isInitialized) return <BrandSplash />

  return <>{children}</>
}


export default AuthGuard
