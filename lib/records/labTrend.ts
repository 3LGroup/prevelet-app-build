/**
 * Lab trends, built to the founder's Lab trend SFDA note and Engineering rules
 * (Nov 2026). A trend is the same test, identified by its code, with the
 * IDENTICAL recorded unit string, ordered by specimen date, and only when there
 * are at least two dated numeric results. Nothing is converted, combined or
 * interpreted: no labels, directions, risk or advice.
 *
 * On since 14 Dec 2026 (founder, Q13: SFDA approval for descriptive lab trends only).
 * Since 17 Dec 2026 results typed in by hand make trends, as glucose and vitals do
 * (founder: "If you enter manually we can just give you trends"; uploaded files are
 * only saved while automatic reading is off). The same test, the identical unit and
 * the same method when both name one; actual specimen dates; at least two numeric
 * results. Unmatched results stay in Records without a chart. Pure, so `npm test`
 * covers every rule.
 */
import type { LabResultLike } from './labTemplate'

/**
 * A report whose results can make a trend and appear in the Health Report: typed in by
 * a person (founder, 17 Dec 2026, replacing her 14 Dec "never typed in") or read from
 * its uploaded file.
 */
export const isTrendSource = (r: { file_name?: string | null; file_path?: string | null; extraction_status?: string | null }): boolean =>
  r.extraction_status === 'manual' || !!(r.file_name || r.file_path)

/** A report whose results someone typed in, so they are labelled "Entered manually". */
export const isTypedLabReport = (r: { extraction_status?: string | null }): boolean => r.extraction_status === 'manual'

/** Founder, 14 Dec 2026, Q13: SFDA approved descriptive lab trends. */
export const LAB_TREND_ENABLED = true

/** At least this many dated numeric results before a trend is drawn. */
export const TREND_MIN_POINTS = 2

export interface TrendPoint {
  /** The specimen date, YYYY-MM-DD. */
  day: string
  value: number
  resultId: string
  reportId: string
}

export interface TrendSeries {
  code: string
  name: string
  /** Exactly as the laboratory printed it. */
  unit: string
  points: TrendPoint[]
}

/** Comparable method: either result names none, or both name the same one (Q13). */
const sameMethod = (a: LabResultLike, b: LabResultLike) => {
  const m = (x: LabResultLike) => (x.method ?? '').trim().toLowerCase()
  return !m(a) || !m(b) || m(a) === m(b)
}

const usable = (r: LabResultLike) =>
  r.readable && r.value_num != null && Number.isFinite(Number(r.value_num)) && !!r.unit?.trim() && !!r.collected_on

/**
 * The trend for one result: every comparable result (this one included) from
 * reports that count (`isTrendSource`), oldest first. Null when there are fewer than two.
 */
export function trendFor(target: LabResultLike, all: LabResultLike[], trendReportIds: ReadonlySet<string>): TrendSeries | null {
  if (!usable(target) || !trendReportIds.has(target.report_id)) return null
  const seen = new Set<string>()
  const points: TrendPoint[] = []
  for (const r of [target, ...all]) {
    if (seen.has(r.id)) continue
    seen.add(r.id)
    if (!usable(r) || !trendReportIds.has(r.report_id)) continue
    if (r.analyte_code !== target.analyte_code || r.unit !== target.unit || !sameMethod(r, target)) continue
    const day = String(r.collected_on).slice(0, 10)
    // A history report repeats results that other reports already hold: the same day and value is one result.
    if (points.some((p) => p.day === day && p.value === Number(r.value_num))) continue
    points.push({ day, value: Number(r.value_num), resultId: r.id, reportId: r.report_id })
  }
  if (points.length < TREND_MIN_POINTS) return null
  points.sort((a, b) => a.day.localeCompare(b.day) || a.resultId.localeCompare(b.resultId))
  return { code: target.analyte_code, name: target.analyte_name, unit: target.unit as string, points }
}

/**
 * A trend for each test of a report that has one, in the report's order. A history report holds a test
 * many times: its own results are points too, and the test still gets one trend.
 */
export function trendsForReport(results: LabResultLike[], history: LabResultLike[], trendReportIds: ReadonlySet<string>): TrendSeries[] {
  const out: TrendSeries[] = []
  for (const r of results) {
    const day = String(r.collected_on).slice(0, 10)
    if (out.some((s) => s.code === r.analyte_code && s.unit === r.unit && s.points.some((p) => p.day === day && p.value === Number(r.value_num)))) continue
    const s = trendFor(r, [...results, ...history], trendReportIds)
    if (s) out.push(s)
  }
  return out
}
