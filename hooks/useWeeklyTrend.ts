import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { analyzeWeeklyTrend, trendAlertReason, type WeeklyTrend } from '../lib/trend-engine'
import { createPatientEvent, hasActiveEvent } from '../lib/event-manager'
import { broadcastAlert } from '../lib/realtime-alerts'
import type { BraceletReading, Patient } from '../types/database'

interface Options {
  patient: Patient | null
  /** When true, raise a deduped caregiver alert + patient nudge on a concerning trend. */
  emitAlerts?: boolean
  refreshMs?: number
}

/**
 * Fetches the past week of vitals, runs the weekly trend engine, and (optionally)
 * closes the loop when a worsening trend appears: a realtime caregiver alert, a
 * gentle patient nudge toward a doctor consult, and a monitoring-tier event.
 * Deduped so it fires once per episode, not on every dashboard mount.
 */
export function useWeeklyTrend({ patient, emitAlerts = false, refreshMs = 300000 }: Options) {
  const [trend, setTrend] = useState<WeeklyTrend | null>(null)
  const [loading, setLoading] = useState(true)
  const emittedRef = useRef(false)

  const run = useCallback(async () => {
    if (!patient) return
    setLoading(true)
    try {
      const since = new Date(Date.now() - 7 * 864e5).toISOString()
      const { data } = await supabase
        .from('bracelet_readings')
        .select('*')
        .eq('patient_id', patient.id)
        .eq('quality', 'reliable')
        .gte('timestamp', since)
        .order('timestamp', { ascending: false })
        .limit(500)

      const result = analyzeWeeklyTrend((data as BraceletReading[]) || [])
      setTrend(result)

      if (emitAlerts && result.hasConcerningTrend) {
        await emitTrendAlert(patient.id, result, emittedRef)
      }
    } finally {
      setLoading(false)
    }
  }, [patient, emitAlerts])

  useEffect(() => {
    run()
    if (!patient) return
    const id = setInterval(run, refreshMs)
    return () => clearInterval(id)
  }, [run, patient, refreshMs])

  return { trend, loading, refresh: run }
}

async function emitTrendAlert(
  patientId: string,
  trend: WeeklyTrend,
  emittedRef: { current: boolean },
) {
  if (emittedRef.current) return
  // Don't re-alert if a worsening trend was already flagged for this patient recently.
  const since = new Date(Date.now() - 3 * 864e5).toISOString()
  const { data: existing } = await supabase
    .from('alerts')
    .select('id')
    .eq('patient_id', patientId)
    .ilike('reason', 'Worsening trend%')
    .gte('created_at', since)
    .limit(1)
  if (existing && existing.length) { emittedRef.current = true; return }

  emittedRef.current = true
  const reason = trendAlertReason(trend)

  // Caregiver: realtime alert (medium — an early warning, not an emergency).
  await supabase.from('alerts').insert({
    patient_id: patientId, severity: 'medium', reason, acknowledged: false, state: 'open',
  })
  await broadcastAlert({ patient_id: patientId, severity: 'medium', reason })

  // No push to the wearer: weekly insights are timeline-only (V1 push copy).

  // Fold the trend into the monitoring tier (deduped by the event's own 3-day life).
  const active = await hasActiveEvent(patientId, 'moderate_symptom')
  if (!active) {
    await createPatientEvent(patientId, 'moderate_symptom', {
      notes: `Worsening 7-day vitals trend: ${trend.concerning.map((m) => m.reason).join(', ')}`,
    })
  }
}

export default useWeeklyTrend
