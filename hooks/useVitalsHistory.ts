/**
 * One patient's vital history for a range, from the server's vitals_history
 * function, plus labelled chart points. RLS decides what comes back, so a
 * caregiver only ever gets patients they are linked to.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fmtDate, fmtTime } from '../lib/i18n'
import {
  bucketsFor, historyArgs, seriesFor,
  type Bucket, type HistoryField, type HistoryRow, type VitalRange,
} from '../lib/vitalsHistory'
import type { ChartPoint } from '../components/ui'

function bucketLabel(range: VitalRange, b: Bucket): string {
  if (range === 'Day') return fmtTime(b.end, { hour: 'numeric', hour12: true })
  if (range === 'Week') return fmtDate(b.start, { weekday: 'short' })
  return fmtDate(b.start, { day: 'numeric', month: 'short' })
}

export function useVitalsHistory(patientId: string | undefined, range: VitalRange) {
  // Rows stay with the buckets they were requested for: the Day range's edges
  // move with the clock, and recomputing them would shift rows by one bucket.
  const [state, setState] = useState<{ rows: HistoryRow[]; buckets: Bucket[]; range: VitalRange }>(
    () => ({ rows: [], buckets: bucketsFor(range), range }),
  )
  const [loading, setLoading] = useState(true)
  // Only the newest request may fill the screen when the range changes quickly.
  const latest = useRef(0)

  const load = useCallback(async () => {
    if (!patientId) return
    const ticket = ++latest.current
    setLoading(true)
    const buckets = bucketsFor(range)
    const { data, error } = await supabase.rpc('vitals_history', historyArgs(patientId, range, buckets))
    if (ticket !== latest.current) return
    if (error) console.warn('[vitals-history] not loaded:', error.message)
    setState({ rows: (data as HistoryRow[]) ?? [], buckets, range })
    setLoading(false)
  }, [patientId, range])

  useEffect(() => { load() }, [load])

  const series = useCallback((field: HistoryField) => seriesFor(state.rows, state.buckets, field), [state])

  /** Chart points for a field; `scale` converts the unit (minutes to hours). */
  const chart = useCallback((field: HistoryField, scale = 1): ChartPoint[] => (
    series(field).map((p) => ({
      x: bucketLabel(state.range, state.buckets.find((b) => b.start === p.start)!),
      y: Math.round((p.value * scale) * 10) / 10,
    }))
  ), [series, state])

  return { series, chart, loading, reload: load }
}
