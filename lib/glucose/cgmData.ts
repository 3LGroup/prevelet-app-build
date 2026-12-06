/**
 * Loads the CGM summary for one person: the latest complete 14 day window and the
 * one before it, counted in SQL (cgm_slot_counts, CGM rows only), then the spec 2.6
 * formulas and insights from lib/glucose/cgm.ts. A 14 day CGM window holds about
 * 4,000 readings, past the API's 1,000 row cap, so rows are never fetched for it.
 */
import { supabase } from '../supabase'
import {
  CGM_RANGE, CGM_SLOT_MINUTES, cgmInsights, cgmMetrics, cgmWindows,
  type CgmMetrics, type CgmWindow, type GluInsightId, type SlotCounts,
} from './cgm'

export interface CgmSummary {
  /** Null until the first 14 days of CGM data have passed. */
  window: CgmWindow | null
  metrics: CgmMetrics | null
  previous: CgmMetrics | null
  insights: GluInsightId[]
}

async function countsFor(patientId: string, w: CgmWindow): Promise<SlotCounts> {
  const { data, error } = await supabase.rpc('cgm_slot_counts', {
    p_patient: patientId,
    p_from: w.from.toISOString(),
    p_to: w.to.toISOString(),
    p_slot_minutes: CGM_SLOT_MINUTES,
    p_low: CGM_RANGE.low,
    p_high: CGM_RANGE.high,
  })
  if (error) throw error
  const r = (Array.isArray(data) ? data[0] : data) as Record<string, number | string> | undefined
  const n = (k: string) => Number(r?.[k] ?? 0)
  return { expected: n('expected'), valid: n('valid'), below: n('below'), inRange: n('in_range'), above: n('above'), sumMgdl: n('sum_mgdl') }
}

export async function loadCgmSummary(patientId: string, now: Date = new Date()): Promise<CgmSummary> {
  const { data: first, error } = await supabase.from('glucose_readings').select('measured_at')
    .eq('patient_id', patientId).eq('reading_type', 'cgm')
    .order('measured_at', { ascending: true }).limit(1).maybeSingle()
  if (error) throw error
  const { current, previous } = cgmWindows(first ? new Date((first as { measured_at: string }).measured_at) : null, now)
  if (!current) return { window: null, metrics: null, previous: null, insights: [] }
  const [cur, prev] = await Promise.all([
    countsFor(patientId, current).then(cgmMetrics),
    previous ? countsFor(patientId, previous).then(cgmMetrics) : Promise.resolve(null),
  ])
  return { window: current, metrics: cur, previous: prev, insights: cgmInsights(cur, prev) }
}

/** One source's count, average, lowest and highest in [from, to), counted in SQL. */
export async function loadSourceSummary(
  patientId: string, source: string, from: Date, to: Date,
): Promise<{ count: number; average: number | null; lowest: number | null; highest: number | null }> {
  const { data, error } = await supabase.rpc('glucose_source_summary', {
    p_patient: patientId, p_source: source, p_from: from.toISOString(), p_to: to.toISOString(),
  })
  if (error) throw error
  const r = (Array.isArray(data) ? data[0] : data) as Record<string, number | string | null> | undefined
  const num = (v: unknown) => (v == null ? null : Math.round(Number(v)))
  return { count: Number(r?.readings ?? 0), average: num(r?.average), lowest: num(r?.lowest), highest: num(r?.highest) }
}
