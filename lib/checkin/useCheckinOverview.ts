/**
 * The Check-in landing's state: today's daily check-in, the monthly review's
 * due status, and the calm low-wellbeing insight. Reloads whenever the screen
 * gains focus (e.g. on returning from a check-in) and keeps the scheduled
 * check-in notifications in line with it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFocusEffect } from 'expo-router'
import { useAuthStore } from '../../stores/authStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { shouldSkipCheckin } from '../checkin-questions'
import { localDateKey } from '../dates'
import { hasLowWellbeingPattern, lowWellbeingDays } from './daily'
import { loadCheckinOverview, type CheckinOverview } from './data'
import { monthlyStatus, type MonthlyStatus } from './schedule'
import { syncCheckinNotifications } from './notifications'
import { useCheckinPrefs } from './prefs'

export interface CheckinOverviewState {
  /** Dementia / cognitive impairment: no check-in is asked. */
  skip: boolean
  loading: boolean
  refreshing: boolean
  error: boolean
  dailyDone: boolean
  monthly: MonthlyStatus | null
  /** Days in the last seven with a low answer, when the review shows (≥ 4); else 0. */
  lowPattern: number
  reload: () => Promise<void>
  refresh: () => Promise<void>
}

export function useCheckinOverview(): CheckinOverviewState {
  const patient = useAuthStore((s) => s.patient)
  const fetchPatient = useAuthStore((s) => s.fetchPatient)
  const dailyReminder = useCheckinPrefs((s) => s.dailyReminder)
  const notifPush = useSettingsStore((s) => s.notifPush)
  const skip = !!patient && shouldSkipCheckin({
    chronicIllnesses: patient.chronic_illnesses ?? [],
    cognitiveStatus: patient.cognitive_status,
  })

  const [overview, setOverview] = useState<CheckinOverview | null>(null)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const patientId = patient?.id ?? null
  const reload = useCallback(async () => {
    if (!patientId || skip) { setLoading(false); return }
    try {
      const o = await loadCheckinOverview(patientId)
      if (!alive.current) return
      setOverview(o)
      setLoadedFor(localDateKey())
      setError(false)
    } catch (e) {
      console.warn('[checkin] overview failed to load:', e)
      if (alive.current) setError(true)
    } finally {
      if (alive.current) setLoading(false)
    }
  }, [patientId, skip])

  useFocusEffect(useCallback(() => { void reload() }, [reload]))

  const refresh = useCallback(async () => {
    setRefreshing(true)
    try {
      await fetchPatient()
      await reload()
    } finally {
      if (alive.current) setRefreshing(false)
    }
  }, [fetchPatient, reload])

  const monthly = useMemo<MonthlyStatus | null>(() => {
    if (!patient || skip || !overview) return null
    return monthlyStatus({
      dueOn: patient.monthly_review_due_on ?? null,
      createdAt: patient.created_at,
      lastCycleDueOn: overview.lastReview?.cycle_due_on ?? null,
    })
    // loadedFor: recompute when the day rolls over and the data reloads.
  }, [patient, skip, overview, loadedFor])

  const dailyDone = !!overview?.todayDone && loadedFor === localDateKey()
  const lowDays = overview ? lowWellbeingDays(overview.recent) : 0
  const lowPattern = overview && hasLowWellbeingPattern(overview.recent) ? lowDays : 0

  // Keep the device's check-in notifications in line with what we know.
  const patientRef = useRef(patient)
  patientRef.current = patient
  const monthlyDueOn = monthly && monthly.notifiable ? monthly.dueOn : null
  const ready = !!patientId && (skip || !!overview)
  useEffect(() => {
    if (!ready) return
    void syncCheckinNotifications(patientRef.current, { dailyDoneToday: dailyDone, monthlyDueOn })
  }, [ready, patientId, skip, dailyDone, monthlyDueOn, dailyReminder, notifPush])

  return { skip, loading: loading && !overview, refreshing, error, dailyDone, monthly, lowPattern, reload, refresh }
}
