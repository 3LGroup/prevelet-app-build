import { useEffect, useState, useCallback, useRef } from 'react'
import { hasOpenSimilarAlert } from '../lib/alert-dedupe'
import { supabase } from '../lib/supabase'
import { broadcastAlert } from '../lib/realtime-alerts'
import { analyzePatient, type PredictiveAnalysis } from '../lib/predictive'
import type { Patient } from '../types/database'

interface Options {
  patient: Patient | null
  /** Also emit deduped predictive alerts to caregivers (use on the patient app). */
  emitAlerts?: boolean
  refreshMs?: number
}

/**
 * Fetches recent monitoring data, runs the predictive engine, and (optionally)
 * raises deduped predictive alerts. Returns the analysis for the Insights UI.
 */
export function usePredictiveInsights({ patient, emitAlerts = false, refreshMs = 120000 }: Options) {
  const [analysis, setAnalysis] = useState<PredictiveAnalysis | null>(null)
  const [loading, setLoading] = useState(true)
  const emittedRef = useRef<Set<string>>(new Set())

  const run = useCallback(async () => {
    if (!patient) return
    setLoading(true)
    try {
      const since = new Date(); since.setHours(since.getHours() - 48)
      const [readingsRes, glucoseRes, eventsRes, checkinsRes] = await Promise.all([
        supabase.from('bracelet_readings').select('*').eq('patient_id', patient.id).eq('quality', 'reliable')
          .gte('timestamp', since.toISOString()).order('timestamp', { ascending: false }).limit(100),
        supabase.from('glucose_readings').select('*').eq('patient_id', patient.id)
          .gte('measured_at', since.toISOString()).order('measured_at', { ascending: false }).limit(100),
        supabase.from('patient_events').select('*').eq('patient_id', patient.id).limit(50),
        supabase.from('check_ins').select('*').eq('patient_id', patient.id)
          .order('created_at', { ascending: false }).limit(14),
      ])

      const result = analyzePatient({
        patient,
        readings: (readingsRes.data as any) || [],
        glucose: (glucoseRes.data as any) || [],
        events: (eventsRes.data as any) || [],
        checkIns: (checkinsRes.data as any) || [],
      })
      setAnalysis(result)

      // Predictive alert generation (deduped per session by reason)
      if (emitAlerts && result.predictiveAlerts.length) {
        for (const a of result.predictiveAlerts) {
          const key = a.reason.slice(0, 40)
          if (emittedRef.current.has(key)) continue
          emittedRef.current.add(key)
          // Avoid duplicating a similar unseen alert (the stored reason carries
          // the "Predicted: " prefix, so match on that).
          if (await hasOpenSimilarAlert(patient.id, `Predicted: ${a.reason}`)) continue
          await supabase.from('alerts').insert({
            patient_id: patient.id, severity: a.severity, reason: `Predicted: ${a.reason}`,
            // File 06 §4: insights never become push notifications.
            acknowledged: false, state: 'open', push: false,
          })
          await broadcastAlert({ patient_id: patient.id, severity: a.severity, reason: `Predicted: ${a.reason}` })
        }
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

  return { analysis, loading, refresh: run }
}

export default usePredictiveInsights
