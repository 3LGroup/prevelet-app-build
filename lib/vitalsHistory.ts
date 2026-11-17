/**
 * Time ranges for vital history (All vitals, Insights): which buckets a range
 * is drawn in, and how the server's vitals_history rows fill them. Pure, so
 * the bucket edges can be tested; the query lives in hooks/useVitalsHistory.
 */

export const VITAL_RANGES = ['Day', 'Week', 'Month'] as const
export type VitalRange = (typeof VITAL_RANGES)[number]
export const RANGE_LABEL_KEY: Record<VitalRange, string> = {
  Day: 'patient.rangeDay', Week: 'patient.rangeWeek', Month: 'patient.rangeMonth',
}

export interface Bucket { start: number; end: number }

const DAY = 86400e3

/** 8 three-hour blocks to now, the last 7 days, or the last 30 days in 5-day blocks. */
export function bucketsFor(range: VitalRange, now: Date = new Date()): Bucket[] {
  if (range === 'Day') {
    const end = now.getTime()
    return Array.from({ length: 8 }, (_, i) => {
      const start = end - (8 - i) * 3 * 3600e3
      return { start, end: start + 3 * 3600e3 }
    })
  }
  const today = new Date(now); today.setHours(0, 0, 0, 0)
  if (range === 'Week') {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today); d.setDate(d.getDate() - (6 - i))
      return { start: d.getTime(), end: d.getTime() + DAY }
    })
  }
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(today); d.setDate(d.getDate() - (29 - i * 5))
    return { start: d.getTime(), end: d.getTime() + 5 * DAY }
  })
}

const STRIDE: Record<VitalRange, string> = { Day: '3 hours', Week: '1 day', Month: '5 days' }

/** The rpc arguments that make vitals_history's buckets line up with bucketsFor. */
export function historyArgs(patientId: string, range: VitalRange, buckets: Bucket[]) {
  const origin = new Date(buckets[0].start).toISOString()
  return { p_patient: patientId, p_since: origin, p_bucket: STRIDE[range], p_origin: origin }
}

export interface HistoryRow {
  bucket: string
  heart_rate: number | null
  systolic: number | null
  diastolic: number | null
  spo2: number | null
  temperature: number | null
  sleep_minutes: number | null
  steps: number | null
  glucose: number | null
}

export type HistoryField = Exclude<keyof HistoryRow, 'bucket'>

export interface Point { start: number; value: number }

/** One point per bucket that has a value; numeric columns can arrive as strings. */
export function seriesFor(rows: HistoryRow[], buckets: Bucket[], field: HistoryField): Point[] {
  return buckets.flatMap((b) => {
    const row = rows.find((r) => { const t = Date.parse(r.bucket); return t >= b.start && t < b.end })
    const raw = row?.[field]
    if (raw == null) return []
    const value = Number(raw)
    return Number.isFinite(value) && value > 0 ? [{ start: b.start, value }] : []
  })
}

export function average(points: Point[]): number | null {
  return points.length ? points.reduce((sum, p) => sum + p.value, 0) / points.length : null
}
