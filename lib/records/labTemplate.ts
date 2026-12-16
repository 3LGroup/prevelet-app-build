/**
 * The fixed lab-report template (File 04 §07, File 06 §6). Pure — no app
 * imports beyond data — so it is unit-tested and shared by the Lab Results
 * screen, the stored `lab_reports.overview` and the physician PDF.
 *
 * Fixed display order: Overview (≤3 statements, abnormal findings first) ·
 * Who to Consult (only when something is outside the laboratory's range; up to
 * three specialties) · All Results · Original Report.
 *
 * Every judgement is made against the LABORATORY'S OWN printed range. With no
 * range a result is 'unknown' — never assumed normal. A report that was only
 * partly read never produces an all-normal statement. Comparisons are made
 * only with an earlier result of the same test in the same unit (and method,
 * when both say), and "improved" only when the change moved towards the range
 * while staying on the same side of it.
 *
 * The template is built as structured sentences (keys + test references), and
 * rendered per language at display: Arabic in the app, English for the stored
 * overview and the physician report.
 */
import type { LabExtractionStatus } from '../../types/database'
import { ANALYTES, analyteByCode, SPECIALTY_EN, type SpecialtyCode } from './analytes'
import { en as EN_STRINGS } from '../strings/records'
import { fmtReportDate } from '../dates'

export const LAB_TEMPLATE_VERSION = 'lab-template-v1-2026-10-18'
/**
 * Whether the screens may show this template's judgements: the Overview, Who to
 * Consult, above / below / within labels, and higher / lower than before. Off while
 * the SFDA review is open (Lab trend SFDA note): people see their recorded results,
 * the range as printed and the original file. Turn on only with the founder's word.
 */
export const LAB_INTERPRETATION_ENABLED = false
/** Overview statements, at most. */
export const OVERVIEW_MAX = 3
/** Specialties in "Who to Consult", at most. */
export const CONSULT_MAX = 3

export type LabFlag = 'low' | 'normal' | 'high' | 'unknown'
export type LabComparison = 'higher' | 'lower' | 'unchanged'

/** The fields of a lab_results row the template reads. */
export interface LabResultLike {
  id: string
  report_id: string
  analyte_code: string
  analyte_name: string
  value_num: number | null
  value_text?: string | null
  unit: string | null
  ref_low: number | null
  ref_high: number | null
  ref_text?: string | null
  method?: string | null
  collected_on: string | null
  readable: boolean
  created_at: string
}

export interface TestRef { code: string; name: string }

export interface Sentence {
  key: string
  test?: TestRef
  tests?: TestRef[]
  /** 'YYYY-MM-DD' */
  date?: string
}

export interface TemplateRow {
  result: LabResultLike
  flag: LabFlag
  previous: LabResultLike | null
  comparison: LabComparison | null
}

export type TemplateKind = 'pending' | 'empty' | 'unreadable' | 'all_normal' | 'findings'

export interface LabTemplate {
  kind: TemplateKind
  overview: Sentence[]
  /** Specialty codes, ≤ CONSULT_MAX — only when something is outside range. */
  consult: SpecialtyCode[]
  rows: TemplateRow[]
  /** Some of the report could not be read (or pages are missing). */
  partial: boolean
}

// ─── Flags and comparisons ─────────────────────────────────────────────────

/** Judge a value against the laboratory's own range (either bound may be missing). */
export function computeFlag(
  value: number | null | undefined, low: number | null | undefined, high: number | null | undefined, readable = true,
): LabFlag {
  if (!readable || value == null || !Number.isFinite(value)) return 'unknown'
  const lo = low != null && Number.isFinite(low) ? low : null
  const hi = high != null && Number.isFinite(high) ? high : null
  if (lo == null && hi == null) return 'unknown'
  if (lo != null && hi != null && lo > hi) return 'unknown'
  if (lo != null && value < lo) return 'low'
  if (hi != null && value > hi) return 'high'
  return 'normal'
}

/** 'mg/dL' ≡ 'mg / dl'; 'µmol/L' ≡ 'umol/l'. */
export function normalizeUnit(u: string | null | undefined): string {
  return String(u ?? '').toLowerCase().replace(/\s+/g, '').replace(/[µμ]/g, 'u')
}

export function sameUnit(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = normalizeUnit(a), y = normalizeUnit(b)
  return x !== '' && x === y
}

function methodsCompatible(a?: string | null, b?: string | null): boolean {
  const x = String(a ?? '').trim().toLowerCase(), y = String(b ?? '').trim().toLowerCase()
  return !x || !y || x === y
}

/** The day a result belongs to: its collection date, else the day it was saved. */
export function resultDay(r: Pick<LabResultLike, 'collected_on' | 'created_at'>): string {
  return (r.collected_on || r.created_at || '').slice(0, 10)
}

/**
 * The most recent EARLIER comparable result of the same test: same code, same
 * unit, compatible method, readable numeric value, from another report.
 */
export function findPrevious(current: LabResultLike, history: LabResultLike[]): LabResultLike | null {
  if (current.value_num == null || !current.readable) return null
  const day = resultDay(current)
  let best: LabResultLike | null = null
  for (const h of history) {
    if (h.id === current.id || h.report_id === current.report_id) continue
    if (h.analyte_code !== current.analyte_code || !h.readable || h.value_num == null || !Number.isFinite(h.value_num)) continue
    if (!sameUnit(h.unit, current.unit) || !methodsCompatible(h.method, current.method)) continue
    const hd = resultDay(h)
    if (!hd || !day || hd >= day) continue
    if (!best || hd > resultDay(best)) best = h
  }
  return best
}

export function compareValues(current: number, previous: number): LabComparison {
  const a = Math.round(current * 1e6), b = Math.round(previous * 1e6)
  return a > b ? 'higher' : a < b ? 'lower' : 'unchanged'
}

/**
 * The comparison sentence for an out-of-range result, or null when none is
 * supportable. "Improved" only when the value moved TOWARDS the range and is
 * still on the same side of it (unambiguous); otherwise plain higher/lower.
 */
export function comparisonSentence(row: TemplateRow, pronoun: boolean): Sentence | null {
  const { result, previous, flag } = row
  if (!previous || result.value_num == null || previous.value_num == null) return null
  if (flag !== 'low' && flag !== 'high') return null
  const cmp = compareValues(result.value_num, previous.value_num)
  if (cmp === 'unchanged') return null
  const test: TestRef = { code: result.analyte_code, name: result.analyte_name }
  const prevFlag = computeFlag(previous.value_num, previous.ref_low ?? result.ref_low, previous.ref_high ?? result.ref_high)
  const improved = (flag === 'low' && cmp === 'higher' && prevFlag === 'low')
    || (flag === 'high' && cmp === 'lower' && prevFlag === 'high')
  if (improved) {
    const key = flag === 'low' ? 'ImprovedLow' : 'ImprovedHigh'
    return pronoun ? { key: `rec.labIt${key}` } : { key: `rec.labTest${key}`, test }
  }
  const dir = cmp === 'higher' ? 'Higher' : 'Lower'
  const date = resultDay(previous)
  return pronoun ? { key: `rec.labIt${dir}`, date } : { key: `rec.labTest${dir}`, test, date }
}

// ─── Who to consult ────────────────────────────────────────────────────────

/**
 * Up to three specialties for the out-of-range results, deduped. Round-robin
 * by rank so each finding's primary specialty is represented before anyone's
 * secondary one. A finding outside the catalog falls back to Family Medicine.
 */
export function consultFor(abnormal: LabResultLike[], max = CONSULT_MAX): SpecialtyCode[] {
  if (abnormal.length === 0) return []
  const lists = abnormal.map((r) => analyteByCode(r.analyte_code)?.specialties ?? ['family_medicine' as SpecialtyCode])
  const out: SpecialtyCode[] = []
  const depth = Math.max(...lists.map((l) => l.length))
  for (let rank = 0; rank < depth && out.length < max; rank++) {
    for (const l of lists) {
      const s = l[rank]
      if (s && !out.includes(s)) out.push(s)
      if (out.length >= max) break
    }
  }
  return out
}

// ─── The template ──────────────────────────────────────────────────────────

/** Within a flag group, results follow the catalog order. */
const ORDER = new Map<string, number>(ANALYTES.map((a, i) => [a.code, i]))
function catalogIndex(code: string): number {
  return ORDER.get(code) ?? 1000
}

const FLAG_RANK: Record<LabFlag, number> = { high: 0, low: 0, normal: 1, unknown: 2 }

/** The results of each test together: one row for an ordinary report, several dates for a history. */
export function byTest(rows: TemplateRow[]): TemplateRow[][] {
  const groups = new Map<string, TemplateRow[]>()
  for (const r of rows) groups.set(r.result.analyte_code, [...(groups.get(r.result.analyte_code) ?? []), r])
  return [...groups.values()]
}

export function buildLabTemplate(input: {
  status: LabExtractionStatus
  results: LabResultLike[]
  /** Earlier results of this patient (any report) for comparisons. */
  history?: LabResultLike[]
}): LabTemplate {
  const { status, results } = input
  const history = input.history ?? []
  const rows: TemplateRow[] = results.map((r) => {
    const flag = computeFlag(r.value_num, r.ref_low, r.ref_high, r.readable)
    const previous = findPrevious(r, history)
    const comparison = previous && r.value_num != null && previous.value_num != null
      ? compareValues(r.value_num, previous.value_num) : null
    return { result: r, flag, previous, comparison }
  })
  rows.sort((a, b) => {
    const ua = a.result.readable ? 0 : 1, ub = b.result.readable ? 0 : 1
    if (ua !== ub) return ua - ub
    if (FLAG_RANK[a.flag] !== FLAG_RANK[b.flag]) return FLAG_RANK[a.flag] - FLAG_RANK[b.flag]
    return catalogIndex(a.result.analyte_code) - catalogIndex(b.result.analyte_code)
  })

  // A history report holds a test on many dates: its results stand together, newest first.
  const place = new Map<string, number>()
  for (const r of rows) if (!place.has(r.result.analyte_code)) place.set(r.result.analyte_code, place.size)
  const repeats = place.size < rows.length
  if (repeats) {
    rows.sort((a, b) => place.get(a.result.analyte_code)! - place.get(b.result.analyte_code)!
      || resultDay(b.result).localeCompare(resultDay(a.result)))
  }

  const seen = new Set<string>()
  // The overview speaks of each test once, by its newest result.
  const readable = rows.filter((r) => r.result.readable && !seen.has(r.result.analyte_code) && !!seen.add(r.result.analyte_code))
  const anyUnreadable = rows.some((r) => !r.result.readable)
  const partial = status === 'partial' || status === 'unreadable' || anyUnreadable

  if (readable.length === 0) {
    if (status === 'pending') return { kind: 'pending', overview: [], consult: [], rows, partial: false }
    if (status === 'unreadable' || status === 'partial' || status === 'extracted' || anyUnreadable) {
      return { kind: 'unreadable', overview: [{ key: 'rec.labUnreadable' }], consult: [], rows, partial: true }
    }
    return { kind: 'empty', overview: [], consult: [], rows, partial: false }
  }

  const abnormal = readable.filter((r) => r.flag === 'low' || r.flag === 'high')
  const normal = readable.filter((r) => r.flag === 'normal')
  const unknown = readable.filter((r) => r.flag === 'unknown')

  // All normal: complete report, every reviewed result has a range and is inside it.
  if (abnormal.length === 0 && unknown.length === 0 && !partial && !repeats && normal.length > 0) {
    return { kind: 'all_normal', overview: [{ key: 'rec.labAllNormal' }], consult: [], rows, partial: false }
  }

  const overview: Sentence[] = []
  const room = () => OVERVIEW_MAX - overview.length - (partial ? 1 : 0)

  if (abnormal.length > 0) {
    // One statement per direction, in the order the findings appear.
    const dirs: ('high' | 'low')[] = []
    for (const r of abnormal) if (!dirs.includes(r.flag as 'high' | 'low')) dirs.push(r.flag as 'high' | 'low')
    for (const d of dirs) {
      if (room() <= 0) break
      const tests = abnormal.filter((r) => r.flag === d).map((r) => ({ code: r.result.analyte_code, name: r.result.analyte_name }))
      const word = d === 'high' ? 'Above' : 'Below'
      overview.push(tests.length === 1
        ? { key: `rec.lab${word}One`, test: tests[0] }
        : { key: `rec.lab${word}Many`, tests })
    }
    // One supportable comparison, for the first finding that has one.
    if (room() > 0) {
      const pronoun = abnormal.length === 1
      for (const r of abnormal) {
        const s = comparisonSentence(r, pronoun)
        if (s) { overview.push(s); break }
      }
    }
  }

  if (partial) {
    overview.push({ key: 'rec.labUnreadable' })
  } else if (abnormal.length > 0) {
    if (room() > 0 && normal.length > 0) overview.push({ key: 'rec.labOthersWithin' })
    if (room() > 0 && unknown.length > 0) overview.push({ key: 'rec.labNoRange' })
  } else {
    if (room() > 0 && normal.length > 0) overview.push({ key: 'rec.labWithinRangedOnly' })
    if (room() > 0 && unknown.length > 0) overview.push({ key: 'rec.labNoRange' })
  }

  return {
    kind: 'findings',
    overview,
    consult: consultFor(abnormal.map((r) => r.result)),
    rows,
    partial,
  }
}

// ─── Rendering ─────────────────────────────────────────────────────────────

export interface TemplateLang {
  t: (key: string, params?: Record<string, string | number>) => string
  /** 'YYYY-MM-DD' → a date in this language. */
  date: (day: string) => string
  /** A test as it reads inside a sentence. */
  test: (ref: TestRef) => string
  join: (items: string[], conj: 'and' | 'or') => string
  specialty: (code: string) => string
}

export function renderSentence(s: Sentence, lang: TemplateLang): string {
  const params: Record<string, string> = {}
  if (s.test) params.test = lang.test(s.test)
  if (s.tests) params.tests = lang.join(s.tests.map(lang.test), 'and')
  if (s.date) params.date = lang.date(s.date)
  return lang.t(s.key, params)
}

export function renderOverview(tpl: Pick<LabTemplate, 'overview'>, lang: TemplateLang): string {
  return tpl.overview.map((s) => renderSentence(s, lang)).join(' ')
}

export function renderConsult(codes: string[], lang: TemplateLang): string {
  if (codes.length === 0) return ''
  return lang.t('rec.labConsult', { specialties: lang.join(codes.map(lang.specialty), 'or') })
}

function fill(s: string, params?: Record<string, string | number>) {
  if (params) for (const k in params) s = s.split(`{${k}}`).join(String(params[k]))
  return s
}

/** English list: "A", "A and B", "A, B and C". */
export function joinEnglish(items: string[], conj: 'and' | 'or'): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} ${conj} ${items[items.length - 1]}`
}

/** English, whatever the app language — the stored overview and the physician PDF. */
export const ENGLISH: TemplateLang = {
  t: (key, params) => fill(EN_STRINGS[key] ?? key, params),
  date: (day) => fmtReportDate(day),
  test: (ref) => analyteByCode(ref.code)?.enSentence ?? ref.name,
  join: joinEnglish,
  specialty: (code) => SPECIALTY_EN[code as SpecialtyCode] ?? code,
}
