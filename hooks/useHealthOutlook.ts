/**
 * Health outlook — the screen-facing side of the disease-risk forecast.
 *
 * The forecast is NOT the alert path. Alerts answer "is something wrong right
 * now"; this answers "is something worth raising with a doctor before it
 * becomes an emergency". It is therefore slow, cheap and never urgent: it runs
 * once when a screen opens and then only on an explicit pull-to-refresh, and
 * nothing it returns can raise an alarm.
 *
 * The deterministic detectors always run. When the patient is on alert_mode
 * 'ai' the same findings go to the ai-forecast function for a second reading;
 * when they are not, or when anything at all fails, the rules-only shape comes
 * back and the screens render identically. `mode` says which happened, and the
 * UI tells the reader.
 */
import { V1_SCOPE } from '../lib/v1Scope'
import { useCallback, useEffect, useRef, useState } from 'react'
import { loadClinicalContext } from '../lib/clinical-runner'
import { getForecast, type Forecast } from '../lib/clinical/forecast'
import type { Patient } from '../types/database'

export interface UseHealthOutlook {
  forecast: Forecast | null
  loading: boolean
  /** Re-runs the whole thing, including the AI pass. Costs a call; use sparingly. */
  refresh: () => Promise<void>
}

export function useHealthOutlook(patient: Patient | null | undefined): UseHealthOutlook {
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [loading, setLoading] = useState(false)
  // A screen can mount, unmount and remount while a 20s AI call is in flight.
  // Without this the late resolve writes into a dead component and, worse,
  // overwrites a newer result with an older one.
  const runIdRef = useRef(0)
  const aliveRef = useRef(true)
  useEffect(() => () => { aliveRef.current = false }, [])

  const run = useCallback(async () => {
    if (!patient || !V1_SCOPE.predictiveInsights) return
    const id = ++runIdRef.current
    setLoading(true)
    try {
      const context = await loadClinicalContext(patient)
      const result = await getForecast({
        patientId: patient.id,
        mode: (patient as any).alert_mode ?? 'algorithmic',
        context,
      })
      if (aliveRef.current && id === runIdRef.current) setForecast(result)
    } catch (e) {
      // getForecast already degrades internally; reaching here means the
      // context load itself failed, so there is nothing to show. Keep whatever
      // was on screen rather than blanking it.
      console.warn('[outlook] could not build a forecast', e)
    } finally {
      if (aliveRef.current && id === runIdRef.current) setLoading(false)
    }
  }, [patient])

  useEffect(() => { run() }, [run])

  return { forecast, loading, refresh: run }
}
