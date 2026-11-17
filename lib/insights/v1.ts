/**
 * Predictive Insights — File 06 §4 / File 04 §02.
 *
 * One small Home card. A personal baseline is learnt from an initial 14 days
 * of reliable data; after that, sustained recent multi-day AVERAGES are
 * compared with the usual readings. One-off noise is ignored, nothing is
 * forced daily, and there is no push. Missing or stale data is never called
 * "stable" — it is "not enough reliable data".
 *
 * The change criteria are provisional, testable product rules (File 06 §9:
 * "engineer may choose the method; it must be testable") — one config below.
 */
import type { BraceletReading } from '../../types/database'

export const INSIGHT_RULES = {
  version: 'insights-v1-2026-10',
  baselineDays: 14,
  recentDays: 3,
  /** Days with data needed inside the baseline window for a metric to count. */
  minBaselineDays: 8,
  /** Days with data needed inside the recent window. */
  minRecentDays: 2,
  /** Readings needed on a day for its average to count. */
  minReadingsPerDay: 2,
  /** No reliable reading for this long → insufficient, never "stable". */
  staleHours: 48,
  /** Sustained change that counts as meaningful (recent mean − baseline mean). */
  delta: { hr: 10, sys: 10, dia: 6, spo2: -2, steps: -0.4 /* fraction */ },
} as const

export type InsightMetric = 'hr' | 'bp' | 'spo2' | 'steps'
export type InsightStatus = 'learning' | 'insufficient' | 'stable' | 'change'

export interface InsightChange { metric: InsightMetric; direction: 'higher' | 'lower' }

export interface InsightResult {
  status: InsightStatus
  changes: InsightChange[]
  /** Estimated BP repeatedly in the 130–159 / 80–99 band (no diagnosis) — File 06 §2.3. */
  bpRepeatedlyElevated: boolean
  /** Reliable days of data seen (for "still learning" progress). */
  daysOfData: number
  version: string
}

type Row = Pick<BraceletReading, 'timestamp' | 'heart_rate' | 'systolic' | 'diastolic' | 'spo2' | 'steps' | 'activity'> & { quality?: string | null }

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

/** Per-day means of one metric over the rows in [from, to). */
function dailyMeans(rows: Row[], pick: (r: Row) => number | null | undefined, from: number, to: number): number[] {
  const byDay = new Map<string, number[]>()
  for (const r of rows) {
    const t = Date.parse(r.timestamp)
    if (t < from || t >= to) continue
    const v = pick(r)
    if (v == null || !Number.isFinite(v)) continue
    const k = dayKey(new Date(t))
    const arr = byDay.get(k) ?? []
    arr.push(Number(v))
    byDay.set(k, arr)
  }
  return [...byDay.values()].filter((xs) => xs.length >= INSIGHT_RULES.minReadingsPerDay).map(mean)
}

/** Steps are cumulative per day: take each day's maximum, not a mean. */
function dailyStepTotals(rows: Row[], from: number, to: number): number[] {
  const byDay = new Map<string, number>()
  for (const r of rows) {
    const t = Date.parse(r.timestamp)
    if (t < from || t >= to || r.steps == null) continue
    const k = dayKey(new Date(t))
    byDay.set(k, Math.max(byDay.get(k) ?? 0, Number(r.steps)))
  }
  return [...byDay.values()]
}

export function analyzeInsights(rowsIn: Row[], now: Date = new Date()): InsightResult {
  const R = INSIGHT_RULES
  // Unverified extremes and artifacts never shape an insight.
  const rows = rowsIn.filter((r) => (r.quality ?? 'reliable') === 'reliable')
  const base: Omit<InsightResult, 'status'> = { changes: [], bpRepeatedlyElevated: false, daysOfData: 0, version: R.version }

  if (rows.length === 0) return { ...base, status: 'insufficient' }
  const times = rows.map((r) => Date.parse(r.timestamp))
  const newest = Math.max(...times)
  const oldest = Math.min(...times)
  const dayMs = 864e5
  base.daysOfData = new Set(rows.map((r) => dayKey(new Date(r.timestamp)))).size

  if (now.getTime() - newest > R.staleHours * 3600e3) return { ...base, status: 'insufficient' }

  // BP repeatedly in the elevated band over the last 7 days (any phase).
  const weekAgo = now.getTime() - 7 * dayMs
  const recentBp = rows.filter((r) => Date.parse(r.timestamp) >= weekAgo && r.systolic != null && r.diastolic != null)
  const elevated = recentBp.filter((r) => (r.systolic! >= 130 && r.systolic! < 160) || (r.diastolic! >= 80 && r.diastolic! < 100))
  base.bpRepeatedlyElevated = elevated.length >= 3

  // Still inside the initial 14-day learning window.
  if (now.getTime() - oldest < R.baselineDays * dayMs) return { ...base, status: 'learning' }

  const recentFrom = now.getTime() - R.recentDays * dayMs
  const baseFrom = recentFrom - R.baselineDays * dayMs
  const resting = (r: Row) => (r.activity === 'moving' ? null : r.heart_rate)

  const compare = (recent: number[], baseline: number[]) =>
    recent.length >= R.minRecentDays && baseline.length >= R.minBaselineDays ? mean(recent) - mean(baseline) : null

  const changes: InsightChange[] = []
  let comparable = 0

  const hr = compare(dailyMeans(rows, resting, recentFrom, now.getTime() + 1), dailyMeans(rows, resting, baseFrom, recentFrom))
  if (hr != null) {
    comparable++
    if (Math.abs(hr) >= R.delta.hr) changes.push({ metric: 'hr', direction: hr > 0 ? 'higher' : 'lower' })
  }

  const sys = compare(dailyMeans(rows, (r) => r.systolic, recentFrom, now.getTime() + 1), dailyMeans(rows, (r) => r.systolic, baseFrom, recentFrom))
  const dia = compare(dailyMeans(rows, (r) => r.diastolic, recentFrom, now.getTime() + 1), dailyMeans(rows, (r) => r.diastolic, baseFrom, recentFrom))
  if (sys != null || dia != null) {
    comparable++
    const up = (sys != null && sys >= R.delta.sys) || (dia != null && dia >= R.delta.dia)
    const down = (sys != null && sys <= -R.delta.sys) || (dia != null && dia <= -R.delta.dia)
    if (up) changes.push({ metric: 'bp', direction: 'higher' })
    else if (down) changes.push({ metric: 'bp', direction: 'lower' })
  }

  const o2 = compare(dailyMeans(rows, (r) => r.spo2, recentFrom, now.getTime() + 1), dailyMeans(rows, (r) => r.spo2, baseFrom, recentFrom))
  if (o2 != null) {
    comparable++
    if (o2 <= R.delta.spo2) changes.push({ metric: 'spo2', direction: 'lower' })
  }

  const stepsRecent = dailyStepTotals(rows, recentFrom, now.getTime() + 1)
  const stepsBase = dailyStepTotals(rows, baseFrom, recentFrom)
  if (stepsRecent.length >= R.minRecentDays && stepsBase.length >= R.minBaselineDays) {
    comparable++
    const b = mean(stepsBase)
    if (b > 0 && (mean(stepsRecent) - b) / b <= R.delta.steps) changes.push({ metric: 'steps', direction: 'lower' })
  }

  if (comparable === 0) return { ...base, status: 'insufficient' }
  if (changes.length) return { ...base, status: 'change', changes }
  return { ...base, status: 'stable' }
}

/**
 * The one short sentence for the card, as translation keys + params, so the
 * caller renders it in the app language. Vitals are combined into one
 * sentence; a movement change is its own approved line.
 */
export function insightSentence(r: InsightResult): { key: string; params?: Record<string, string> }[] {
  if (r.status === 'learning') return [{ key: 'ind.insightLearning' }]
  if (r.status === 'insufficient') return [{ key: 'ind.insightInsufficient' }]
  if (r.status === 'stable') return [{ key: 'ind.insightStable' }]
  const vit = r.changes.filter((c) => c.metric !== 'steps')
  const out: { key: string; params?: Record<string, string> }[] = []
  const higher = vit.filter((c) => c.direction === 'higher').map((c) => c.metric)
  const lower = vit.filter((c) => c.direction === 'lower').map((c) => c.metric)
  if (higher.length && lower.length) out.push({ key: 'ind.insightMixed', params: { higher: higher.join(','), lower: lower.join(',') } })
  else if (higher.length) out.push({ key: higher.length > 1 ? 'ind.insightHigherMany' : 'ind.insightHigherOne', params: { subjects: higher.join(',') } })
  else if (lower.length) out.push({ key: lower.length > 1 ? 'ind.insightLowerMany' : 'ind.insightLowerOne', params: { subjects: lower.join(',') } })
  if (r.changes.some((c) => c.metric === 'steps')) out.push({ key: 'ind.insightMovement' })
  return out
}
