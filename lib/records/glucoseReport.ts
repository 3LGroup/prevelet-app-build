/**
 * The blood glucose export (founder, 23 Nov 2026: "a choice of exporting blood
 * glucose summaries and trends alone, not the whole summarized exported file").
 * One locked English A4 document in the physician export's style and shell
 * (documentHtml): the person, a summary by meal context, the daily-average
 * trend, and the readings. Pure: it receives loaded rows and returns HTML.
 *
 * Each source stands alone (founder, 6 Dec 2026): manual entries, the Bluetooth
 * meter and the CGM each get their own summary rows and their own trend, and no
 * figure is ever computed across sources. CGM time in range and the 14 day insights
 * belong to the separate Glucose Trends Report (spec 5.5, BUILD_PLAN item 28, off).
 *
 * Like the physician export it states what was recorded and nothing more: no
 * diagnosis, advice, ranges, targets, or normal / abnormal / high / low labels,
 * and no direction words. Values are mg/dL as saved.
 */
import type { GlucoseContext, GlucoseReadingType } from '../../types/database'
import { GLUCOSE_SOURCES, glucoseSourceKind, ofSource, type GlucoseSourceKind } from '../glucose/sources'
import { ageFrom, addDays, localDateKey, startOfDay } from '../dates'
import {
  NOT_RECORDED, REPORT_COLORS, documentHead, documentHtml, esc, fmtPeriod, fmtShortDate, type Period,
} from './physicianReport'

export const GLUCOSE_TEMPLATE_VERSION = 'glucose-export-v1.0-2026-11'
export const GLUCOSE_NOTE = 'Values are blood glucose readings in mg/dL as recorded in Prevelet during the selected period. No interpretation.'
export const TREND_NOTE = 'Each point is the arithmetic average of the readings from one source recorded on that day. Days without readings are left out. Sources are never combined.'
export const GLUCOSE_DISCLAIMER = 'Prevelet records and shares entered information, which may be incomplete or inaccurate. Meter and sensor readings have limitations. Prevelet does not provide medical care, diagnosis or treatment or replace qualified healthcare professionals.'
/** The readings table lists at most this many (the latest); the summary and trend use every reading. */
export const LIST_MAX = 300

export type GlucosePeriodChoice = '14d' | '30d' | '90d'
export const GLUCOSE_PERIOD_DAYS: Record<GlucosePeriodChoice, number> = { '14d': 14, '30d': 30, '90d': 90 }

/** The last N whole days, today included. */
export function glucosePeriod(choice: GlucosePeriodChoice, now: Date = new Date()): Period {
  const end = startOfDay(now)
  const start = addDays(end, -(GLUCOSE_PERIOD_DAYS[choice] - 1))
  return { start, end, from: start, to: addDays(end, 1) }
}

export interface GlucoseRow {
  value_mgdl: number
  measured_at: string
  context: GlucoseContext | null
  reading_type: GlucoseReadingType | null
  actor_name?: string | null
}

export interface GlucoseSource {
  patientName: string
  dateOfBirth: string | null
  gender: string | null
  period: Period
  generatedAt: Date
  readings: GlucoseRow[]
  logoDataUri?: string | null
}

const CONTEXT_EN: Record<GlucoseContext, string> = {
  fasting: 'Fasting', pre_meal: 'Before meal', post_meal: 'After meal',
  bedtime: 'Bedtime', exercise: 'Exercise', random: 'Other',
}
const CONTEXT_ORDER: (GlucoseContext | null)[] = ['fasting', 'pre_meal', 'post_meal', 'bedtime', 'exercise', 'random', null]
export const SOURCE_EN: Record<GlucoseSourceKind, string> = {
  manual: 'Entered manually', bgm: 'Blood glucose meter', cgm: 'Continuous glucose monitor (CGM)',
}

export const contextLabel = (c: GlucoseContext | null) => (c ? CONTEXT_EN[c] ?? NOT_RECORDED : NOT_RECORDED)
const sourceLabel = (s: GlucoseReadingType | string | null) => SOURCE_EN[glucoseSourceKind(s)]

export interface SummaryRow { label: string; count: number; lowest: string; average: string; highest: string }

const round = (n: number) => String(Math.round(n))

function stats(label: string, values: number[]): SummaryRow {
  if (values.length === 0) return { label, count: 0, lowest: NOT_RECORDED, average: NOT_RECORDED, highest: NOT_RECORDED }
  const sum = values.reduce((a, b) => a + b, 0)
  return { label, count: values.length, lowest: round(Math.min(...values)), average: round(sum / values.length), highest: round(Math.max(...values)) }
}

/** For ONE source's readings: all of them first, then one row per meal context that has readings. */
export function summaryRows(readings: GlucoseRow[]): SummaryRow[] {
  const valid = readings.filter((r) => Number.isFinite(Number(r.value_mgdl)))
  const rows = [stats('All readings', valid.map((r) => Number(r.value_mgdl)))]
  for (const c of CONTEXT_ORDER) {
    const vals = valid.filter((r) => (r.context ?? null) === c).map((r) => Number(r.value_mgdl))
    if (vals.length) rows.push(stats(contextLabel(c), vals))
  }
  return rows
}

export interface SourceSummary { kind: GlucoseSourceKind; label: string; rows: SummaryRow[]; days: DayAverage[] }

/** One block per source that has readings, in the order manual, meter, CGM. */
export function sourceSummaries(readings: GlucoseRow[]): SourceSummary[] {
  return GLUCOSE_SOURCES.map((kind) => {
    const mine = ofSource(readings, kind)
    return { kind, label: SOURCE_EN[kind], rows: mine.length ? summaryRows(mine) : [], days: dailyAverages(mine) }
  }).filter((b) => b.rows.length > 0)
}

export interface DayAverage { day: string; average: number; count: number }

/** The arithmetic average per local day, oldest first; days without readings are absent. */
export function dailyAverages(readings: GlucoseRow[]): DayAverage[] {
  const byDay = new Map<string, number[]>()
  for (const r of readings) {
    const v = Number(r.value_mgdl)
    if (!Number.isFinite(v)) continue
    const day = localDateKey(new Date(r.measured_at))
    const list = byDay.get(day)
    if (list) list.push(v); else byDay.set(day, [v])
  }
  return [...byDay.entries()].sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, vs]) => ({ day, average: vs.reduce((a, b) => a + b, 0) / vs.length, count: vs.length }))
}

/**
 * The daily-average trend as an inline SVG: one line, a dot per day, a few
 * horizontal grid lines with their mg/dL values, and dates under the first,
 * middle and last days. No bands, targets or colour coding.
 */
export function trendSvg(days: DayAverage[], period: Pick<Period, 'start' | 'end'>): string {
  const C = REPORT_COLORS
  const W = 515, H = 178, L = 34, R = 8, T = 20, B = 24
  const span = Math.max(1, Math.round((period.end.getTime() - period.start.getTime()) / 864e5))
  const xOf = (day: string) => {
    const d = (startOfDay(new Date(`${day}T12:00:00`)).getTime() - period.start.getTime()) / 864e5
    return L + (W - L - R) * Math.min(1, Math.max(0, d / span))
  }
  const vals = days.map((d) => d.average)
  const step = 20
  let lo = Math.floor((Math.min(...vals) - 5) / step) * step
  let hi = Math.ceil((Math.max(...vals) + 5) / step) * step
  if (hi - lo < step * 2) { lo -= step; hi += step }
  lo = Math.max(0, lo)
  const yOf = (v: number) => T + (H - T - B) * (1 - (v - lo) / (hi - lo))
  const grid: string[] = []
  const lines = Math.min(5, Math.max(2, Math.round((hi - lo) / step)))
  for (let i = 0; i <= lines; i++) {
    const v = lo + ((hi - lo) * i) / lines
    const y = yOf(v).toFixed(1)
    grid.push(`<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="${C.rule}" stroke-width="0.75"/>`
      + `<text x="${L - 5}" y="${y}" dy="3" text-anchor="end" font-size="7.5" fill="${C.muted}">${Math.round(v)}</text>`)
  }
  const pts = days.map((d) => `${xOf(d.day).toFixed(1)},${yOf(d.average).toFixed(1)}`)
  const path = pts.length > 1 ? `<polyline points="${pts.join(' ')}" fill="none" stroke="${C.accent}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>` : ''
  const dots = days.map((d) => `<circle cx="${xOf(d.day).toFixed(1)}" cy="${yOf(d.average).toFixed(1)}" r="2.2" fill="${C.accent}" stroke="${C.paper}" stroke-width="1"/>`).join('')
  const mid = new Date((period.start.getTime() + period.end.getTime()) / 2)
  const label = (d: Date, anchor: string) => {
    const x = xOf(localDateKey(d)).toFixed(1)
    return `<text x="${x}" y="${H - 6}" text-anchor="${anchor}" font-size="7.5" fill="${C.muted}">${esc(fmtShortDate(d))}</text>`
  }
  return `<svg class="trend" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Daily average blood glucose, mg/dL">`
    + `<text x="${L - 5}" y="8" text-anchor="end" font-size="7" fill="${C.muted}">mg/dL</text>`
    + grid.join('') + path + dots
    + label(period.start, 'start') + label(mid, 'middle') + label(period.end, 'end')
    + `</svg>`
}

const pad2 = (n: number) => String(n).padStart(2, '0')
/** "17 Oct 2026, 08:05" — 24-hour, the document's locked format. */
export function fmtStamp(iso: string): string {
  const d = new Date(iso)
  return `${fmtShortDate(d)}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export function buildGlucoseHtml(src: GlucoseSource): string {
  const generated = fmtShortDate(src.generatedAt)
  const period = fmtPeriod(src.period.start, src.period.end)
  const age = ageFrom(src.dateOfBirth, src.generatedAt)
  const sex = src.gender ? src.gender.charAt(0).toUpperCase() + src.gender.slice(1) : NOT_RECORDED
  const readings = [...src.readings].sort((a, b) => (a.measured_at < b.measured_at ? 1 : -1))
  const blocks: string[] = []
  const h2 = (title: string) => `<h2 data-keep>${esc(title)}</h2>`
  const note = (text: string) => `<p class="note">${esc(text)}</p>`
  const table = (head: string[], rows: string[][], cls = '') =>
    `<table${cls ? ` class="${cls}"` : ''}><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>`
    + `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`

  const logo = `${src.logoDataUri ? `<img class="logo" src="${src.logoDataUri}" alt="">` : ''}<span class="wordmark">Prevelet</span>`
  const head = documentHead(logo, 'BLOOD GLUCOSE EXPORT V1.0', period, generated)

  blocks.push(h2('Patient information'))
  blocks.push(table(['Name', 'Age', 'Sex'], [[
    esc(src.patientName || NOT_RECORDED), esc(age != null ? `${age} years` : NOT_RECORDED), esc(sex),
  ]], 'identity'))

  blocks.push(h2('Blood glucose summary'))
  if (readings.length === 0) {
    blocks.push(`<p class="empty">No blood glucose readings recorded during selected period</p>`)
  } else {
    const bySource = sourceSummaries(readings)
    const periodDays = Math.round((src.period.end.getTime() - src.period.start.getTime()) / 864e5) + 1
    blocks.push(table(['Source', 'Meal context', 'Readings', 'Lowest', 'Average', 'Highest'],
      bySource.flatMap((b) => b.rows.map((r, i) => [i === 0 ? esc(b.label) : '', esc(r.label), esc(r.count), esc(r.lowest), esc(r.average), esc(r.highest)])),
      'numbers'))
    for (const b of bySource) blocks.push(`<p class="line">${esc(b.label)}: days with readings ${b.days.length} of ${periodDays}</p>`)
    blocks.push(note(GLUCOSE_NOTE))

    blocks.push(h2('Daily average trend'))
    for (const b of bySource) {
      blocks.push(`<p class="line" data-keep>${esc(b.label)}</p>`)
      blocks.push(`<div class="chart">${trendSvg(b.days, src.period)}</div>`)
    }
    blocks.push(note(TREND_NOTE))

    blocks.push(h2('Recorded readings'))
    const listed = readings.slice(0, LIST_MAX)
    blocks.push(table(['Date and time', 'Reading (mg/dL)', 'Meal context', 'Source', 'Entered by'], listed.map((r) => [
      esc(fmtStamp(r.measured_at)), esc(Math.round(Number(r.value_mgdl))), esc(contextLabel(r.context)),
      esc(sourceLabel(r.reading_type)), esc(r.actor_name?.trim() || NOT_RECORDED),
    ]), 'readings'))
    if (readings.length > LIST_MAX) blocks.push(note(`The latest ${LIST_MAX} of ${readings.length} readings are listed. The summary and trend use all ${readings.length}.`))
  }

  blocks.push(h2('Information and limitations'))
  blocks.push(`<p class="plain">${esc(GLUCOSE_DISCLAIMER)}</p>`)

  const css = `
  .chart { margin: 2pt 0 2pt; }
  .trend { display: block; }
  .readings td:nth-child(2) { font-weight: 600; }
  .readings td:first-child { white-space: nowrap; }`
  return documentHtml('Prevelet blood glucose export', head, blocks, css)
}
