/**
 * CGM glucose metrics and the 14 day Blood Glucose Insights (V1 backend spec 2.6
 * and 2.7; founder, 6 Dec 2026: "TIR, TBR and TAR must be calculated exclusively
 * using CGM data"). Every function here takes CGM readings only; manual and meter
 * readings never reach it (lib/glucose/sources.ts).
 *
 * Spec 2.6, as built:
 *   Average glucose = sum of valid readings ÷ number of valid readings (consistent sampling)
 *   TIR  = valid time in 70 to 180 inclusive ÷ total valid time × 100
 *   TBR  = valid time < 70 ÷ total valid time × 100
 *   TAR  = valid time > 180 ÷ total valid time × 100
 *   Coverage = valid covered time ÷ total requested time × 100
 * "For equal cadence, valid sample counts are equivalent to time", and a reading is
 * never extended across a missing interval. So time is counted in slots of the CGM's
 * cadence: a slot with a reading is valid time (several readings in one slot count
 * once, at their mean), a slot without one is missing time. TIR + TBR + TAR = 100
 * before rounding. Numbers stay unrounded; only the screen rounds.
 *
 * Insights: "At 14 days, report available metrics. At 28 days, compare the latest
 * complete 14 day period with the preceding complete 14 day period. Require 70%
 * valid coverage in each window for comparison. No overlap." No push.
 *
 * Open with the founder (docs/v1-spec/BUILD_PLAN.md, glucose questions):
 *   - the cadence: CGM_SLOT_MINUTES = 5 comes from the spec's own example
 *     (4032 expected slots in 14 days), not from a device; "derive valid duration
 *     from the CGM cadence and approved gap policy" waits for a real CGM;
 *   - where the 14 day cycle starts (here: the local day of the first CGM reading);
 *   - "materially" in "do not frame improved TIR as improvement if TBR also increases
 *     materially" (here: when GLU_INSIGHT_02 fires, 01 is not shown).
 * Both switches stay off (BUILD_PLAN item 17: 14 day glucose metrics and
 * GLU_INSIGHT_01 to 05 wait for sensor validation and the coverage rules).
 * Pure, so it is unit tested; the database's cgm_slot_counts() does the same counting
 * for a whole window without the API's 1,000 row cap.
 */
import { addDays, startOfDay } from '../dates'
import { V1_RULES } from '../clinical/v1Rules'

/** The CGM summary card (average, TIR, TBR, TAR, coverage). Off: BUILD_PLAN item 17. */
export const CGM_METRICS_ENABLED = false
/** GLU_INSIGHT_01 to 05 on the glucose screen. Off: BUILD_PLAN item 17. */
export const CGM_INSIGHTS_ENABLED = false

/** Provisional: the spec's worked example (14 × 288 = 4032 slots). Per device once one exists. */
export const CGM_SLOT_MINUTES = 5
export const CGM_WINDOW_DAYS = 14
/** Spec 2.6: each window needs 70% valid coverage before two windows are compared. */
export const CGM_COMPARE_MIN_COVERAGE = 70

/** Spec 2.6 range edges: the reporting reference 70 to 180 mg/dL, inclusive. */
export const CGM_RANGE = { low: V1_RULES.glucose.low, high: V1_RULES.glucose.high } as const

/** Spec 2.6 insight triggers (percentage points; mg/dL for the average). */
export const CGM_INSIGHT_TRIGGERS = { tirRise: 5, tbrRise: 1, tarRise: 5, averageChange: 20 } as const

export interface SlotCounts {
  /** Slots in the requested time. */
  expected: number
  /** Slots with at least one reading. */
  valid: number
  below: number
  inRange: number
  above: number
  /** Sum of the slots' values (each slot's mean), for the average. */
  sumMgdl: number
}

export interface CgmMetrics {
  average: number | null
  tir: number | null
  tbr: number | null
  tar: number | null
  coverage: number | null
  validSlots: number
  expectedSlots: number
}

export interface CgmWindow { from: Date; to: Date }

/** Counts the slots of [from, to). The same rule as the SQL function cgm_slot_counts. */
export function slotCounts(
  readings: readonly { value_mgdl: number | string; measured_at: string }[],
  from: Date, to: Date, slotMinutes: number = CGM_SLOT_MINUTES,
): SlotCounts {
  const slotMs = slotMinutes * 60_000
  const start = from.getTime(), end = to.getTime()
  const expected = Math.max(0, Math.floor((end - start) / slotMs))
  const slots = new Map<number, { sum: number; n: number }>()
  for (const r of readings) {
    const at = new Date(r.measured_at).getTime()
    const v = Number(r.value_mgdl)
    if (!Number.isFinite(at) || at < start || at >= end) continue
    if (!Number.isFinite(v) || v <= 0) continue
    const i = Math.floor((at - start) / slotMs)
    if (i >= expected) continue // a partial slot at the end is not requested time
    const s = slots.get(i)
    if (s) { s.sum += v; s.n++ } else slots.set(i, { sum: v, n: 1 })
  }
  let below = 0, inRange = 0, above = 0, sumMgdl = 0
  for (const { sum, n } of slots.values()) {
    const v = sum / n
    sumMgdl += v
    if (v < CGM_RANGE.low) below++
    else if (v > CGM_RANGE.high) above++
    else inRange++
  }
  return { expected, valid: slots.size, below, inRange, above, sumMgdl }
}

/** The spec 2.6 formulas over counted slots. Unrounded. */
export function cgmMetrics(c: SlotCounts): CgmMetrics {
  const pct = (n: number) => (c.valid > 0 ? (n / c.valid) * 100 : null)
  return {
    average: c.valid > 0 ? c.sumMgdl / c.valid : null,
    tir: pct(c.inRange),
    tbr: pct(c.below),
    tar: pct(c.above),
    coverage: c.expected > 0 ? (c.valid / c.expected) * 100 : null,
    validSlots: c.valid,
    expectedSlots: c.expected,
  }
}

/**
 * The latest complete 14 day window and the one before it, counted in local days
 * from the day of the first CGM reading, so a window never overlaps another and the
 * result changes only every 14 days. Null when that window has not ended yet.
 */
export function cgmWindows(firstReadingAt: Date | null, now: Date = new Date()): { current: CgmWindow | null; previous: CgmWindow | null } {
  if (!firstReadingAt) return { current: null, previous: null }
  const anchor = startOfDay(firstReadingAt)
  let k = 0
  while (addDays(anchor, (k + 1) * CGM_WINDOW_DAYS).getTime() <= now.getTime()) k++
  if (k === 0) return { current: null, previous: null }
  const win = (i: number): CgmWindow => ({ from: addDays(anchor, i * CGM_WINDOW_DAYS), to: addDays(anchor, (i + 1) * CGM_WINDOW_DAYS) })
  return { current: win(k - 1), previous: k >= 2 ? win(k - 2) : null }
}

export type GluInsightId = 'GLU_INSIGHT_01' | 'GLU_INSIGHT_02' | 'GLU_INSIGHT_03' | 'GLU_INSIGHT_04' | 'GLU_INSIGHT_05'

/** May these two windows be compared? Both need ≥70% coverage (spec 2.6). */
export function comparable(current: CgmMetrics | null, previous: CgmMetrics | null): boolean {
  const ok = (m: CgmMetrics | null) => !!m && m.coverage != null && m.coverage >= CGM_COMPARE_MIN_COVERAGE && m.validSlots > 0
  return ok(current) && ok(previous)
}

/**
 * GLU_INSIGHT_01 to 05 (spec 2.6), TBR first ("Prioritize TBR increase"). Improved
 * TIR is not shown when TBR rose by its own trigger. Not comparable → none
 * ("If insufficient comparable data, no insight").
 */
export function cgmInsights(current: CgmMetrics | null, previous: CgmMetrics | null): GluInsightId[] {
  if (!comparable(current, previous)) return []
  const c = current!, p = previous!
  const T = CGM_INSIGHT_TRIGGERS
  const out: GluInsightId[] = []
  const tbrUp = c.tbr! - p.tbr! >= T.tbrRise
  if (tbrUp) out.push('GLU_INSIGHT_02')
  if (c.tar! - p.tar! >= T.tarRise) out.push('GLU_INSIGHT_03')
  if (!tbrUp && c.tir! - p.tir! >= T.tirRise) out.push('GLU_INSIGHT_01')
  const dAvg = c.average! - p.average!
  if (dAvg >= T.averageChange) out.push('GLU_INSIGHT_04')
  else if (dAvg <= -T.averageChange) out.push('GLU_INSIGHT_05')
  return out
}

/** Display precision proposed by the spec (5.1): average and the three shares whole, coverage one decimal. */
export function fmtWhole(n: number | null): string { return n == null ? '--' : String(Math.round(n)) }
export function fmtCoverage(n: number | null): string { return n == null ? '--' : (Math.round(n * 10) / 10).toFixed(1) }
