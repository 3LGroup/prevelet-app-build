/**
 * Small pure helpers for the Records screens (glucose trend line, visit
 * validation, month bounds). No app imports, so they are unit-tested.
 */
import { localDateKey } from '../dates'
import { nightsBetween } from './physicianReport'

export { nightsBetween }

// ─── Glucose ───────────────────────────────────────────────────────────────

/** The four meal contexts offered on entry → the stored glucose_readings.context. */
export const MEAL_CONTEXTS = [
  { id: 'before', context: 'pre_meal' },
  { id: 'after', context: 'post_meal' },
  { id: 'fasting', context: 'fasting' },
  { id: 'other', context: 'random' },
] as const

/** Sane bounds for a manual reading (mg/dL). */
export const GLUCOSE_MIN = 20
export const GLUCOSE_MAX = 600

export type GlucoseSourceKind = 'manual' | 'sensor' | 'meter'

/** Manual entry, an imported sensor stream (CGM), or a measured meter value. */
export function glucoseSourceKind(readingType: string | null | undefined): GlucoseSourceKind {
  return readingType === 'cgm' ? 'sensor' : readingType === 'fingerstick' ? 'meter' : 'manual'
}

export interface GlucoseTrend {
  /** Readings in the last 7 days. */
  count: number
  /** Their mean, rounded; null when there are none. */
  average: number | null
  lowest: number | null
  highest: number | null
}

/** The last-7-days trend line under the history — numbers only, no interpretation. */
export function glucoseTrend(readings: { value_mgdl: number; measured_at: string }[], now: Date = new Date(), days = 7): GlucoseTrend {
  const since = now.getTime() - days * 864e5
  const vals = readings
    .filter((r) => { const t = new Date(r.measured_at).getTime(); return t >= since && t <= now.getTime() + 60_000 })
    .map((r) => Number(r.value_mgdl))
    .filter((v) => Number.isFinite(v) && v > 0)
  if (vals.length === 0) return { count: 0, average: null, lowest: null, highest: null }
  return {
    count: vals.length,
    average: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
    lowest: Math.round(Math.min(...vals)),
    highest: Math.round(Math.max(...vals)),
  }
}

// ─── Visits ────────────────────────────────────────────────────────────────

export type AdmissionError = 'dischargeBeforeAdmission' | 'future' | null

/** Two dates only; discharge on or after admission; neither in the future. */
export function validateAdmission(admitted: Date, discharged: Date, now: Date = new Date()): AdmissionError {
  const a = localDateKey(admitted), d = localDateKey(discharged), today = localDateKey(now)
  if (a > today || d > today) return 'future'
  if (d < a) return 'dischargeBeforeAdmission'
  return null
}

/** A visit time may be at most a few minutes ahead of the clock (clock drift). */
export function isFutureTime(at: Date, now: Date = new Date()): boolean {
  return at.getTime() > now.getTime() + 5 * 60_000
}

// ─── Calendar ──────────────────────────────────────────────────────────────

/** [first day of this month, first day of next month) in local time. */
export function monthBounds(now: Date = new Date()): { from: Date; to: Date } {
  const from = new Date(now.getFullYear(), now.getMonth(), 1)
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  return { from, to }
}

/** 'YYYY-MM-DD' of a local day. */
export function dayKey(d: Date): string {
  return localDateKey(d)
}

