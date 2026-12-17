/**
 * The physician export, V1 Backend & Functional Specification section 5 (founder,
 * 5 Dec 2026), replacing the Nov 2026 sample: ONE locked English A4 template,
 * whatever the app language. Pure: it receives already-loaded rows
 * (lib/records/reportData.ts loads them) and returns HTML for expo-print, so every
 * figure here is unit-tested.
 *
 * Fixed order (5): Patient Information (always) · Wearable Measurements (always, "—"
 * for a missing value) · Blood Glucose Summary (diabetes and eligible CGM data) ·
 * Medication Records & Adherence (if any; PRN separate) · Laboratory Records (if
 * any) · Recorded Health Events & Visits (hidden if none) · Monthly Health Review
 * Summary (hidden if no completed review) · Information & Limitations (always).
 * No Patient ID, allergy line, Health Snapshot, activity, sleep, daily check-ins,
 * slogan, corner label or decorative footer: a page number only.
 *
 * It states what was recorded and nothing more: no diagnosis, advice, risk or
 * normal / abnormal labels, and no direction words on lab results (Lab trend SFDA
 * note). Readings marked unreliable never reach this file (the loader selects
 * reliable only).
 */
import type { Medication, MedicationLog, MedicationChange, Encounter, HealthObservation, LabExtractionStatus, Reminder } from '../../types/database'
import { isPrn, weeklyAdherence, withScheduleHistory } from '../meds/doses'
import { ageFrom, addMonths, localDateKey, startOfDay, addDays } from '../dates'
import { analyteByCode } from './analytes'
import type { LabResultLike } from './labTemplate'
import { isTrendSource } from './labTrend'
import { en as REVIEW_EN } from '../strings/review'

export const REPORT_TEMPLATE_VERSION = 'physician-export-v1.0-2026-12'

/**
 * The document's own palette, from the approved sample. The file is a printed
 * document, not app UI, so its colours live here, in this one constant, rather than
 * in the theme.
 */
export const REPORT_COLORS = {
  ink: '#1E1B4B',
  accent: '#6366F1',
  muted: '#687084',
  rule: '#DDE1EE',
  wash: '#F6F7FF',
  paper: '#FFFFFF',
} as const

// The specification's wording (5.2 to 5.4), fixed.
export const NOT_RECORDED = 'Not recorded'
/** A missing value (5: "missing values shown as —"; 5.1: "If dose/unit is absent, show —"). */
export const DASH = '—'
export const WEARABLE_NOTE = 'Summary values are based on available valid readings within the reporting period. Blood pressure readings are estimates. Skin temperature does not represent core body temperature.'
export const GLUCOSE_NOTE = 'Summary based on available CGM data within the selected reporting period.'
export const ADHERENCE_NOTE = 'Adherence is based on medication confirmations recorded in the application and does not establish actual medication intake.'
export const EVENTS_NOTE = 'Information is based on records entered by the individual or an authorized caregiver.'
export const LIMITATIONS = [
  'This report summarizes information recorded through PREVELET, including wearable measurements, connected devices and information provided by the user or authorized caregivers. Information may be incomplete or inaccurate.',
  'Wearable blood pressure readings are estimates. Medication confirmations do not establish actual medication intake. Laboratory trends are presented without medical interpretation.',
  'PREVELET does not provide medical diagnosis or treatment. This report does not replace professional medical assessment.',
] as const

// ─── Reporting period ──────────────────────────────────────────────────────

/** 5: "Selected 7D, 1M, 3M, 6M, 1Y". `custom` stays for the code's own tests and callers, not offered on screen. */
export type PeriodChoice = '7d' | '1m' | '3m' | '6m' | '1y' | 'custom'
export const PERIOD_CHOICES: readonly Exclude<PeriodChoice, 'custom'>[] = ['7d', '1m', '3m', '6m', '1y']

export interface Period {
  /** First day (local midnight). */
  start: Date
  /** Last day (local midnight) — inclusive. */
  end: Date
  /** Query bounds: [from, to). Inclusive start, exclusive end (5). */
  from: Date
  to: Date
  choice?: PeriodChoice
}

/**
 * The period for a choice. Presets end today and start the same calendar day back
 * (actual dates, not day counts for months: 5). A custom period is any valid
 * interval of whole days with start ≤ end and end not after today. Returns null for
 * an invalid custom period.
 */
export function periodRange(choice: PeriodChoice, now: Date = new Date(), custom?: { start: Date; end: Date }): Period | null {
  const today = startOfDay(now)
  let start: Date
  let end: Date = today
  if (choice === 'custom') {
    if (!custom) return null
    start = startOfDay(custom.start)
    end = startOfDay(custom.end)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null
    if (start.getTime() > end.getTime() || end.getTime() > today.getTime()) return null
  } else if (choice === '7d') {
    start = startOfDay(addDays(today, -7))
  } else {
    const months = choice === '1m' ? 1 : choice === '3m' ? 3 : choice === '6m' ? 6 : 12
    start = startOfDay(addMonths(today, -months))
  }
  return { start, end, from: start, to: addDays(end, 1), choice }
}

/** Whole local days in the period, inclusive. */
export function daysInPeriod(p: Pick<Period, 'start' | 'end'>): number {
  let n = 0
  for (let d = new Date(p.start); d.getTime() <= p.end.getTime(); d = addDays(d, 1)) n++
  return n
}

/**
 * Master spec 14.01 / configuration report_export.review_limits: 1 review for 7 days
 * or 1 month, up to 3 for 3 months, 6 months or 1 year.
 */
export function reviewLimit(choice: PeriodChoice | undefined): number {
  return choice === '7d' || choice === '1m' ? 1 : 3
}

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A 'YYYY-MM-DD' stays that calendar day; anything longer is an instant, shown locally. */
const toDate = (d: Date | string) => (typeof d === 'string' ? new Date(d.length === 10 ? `${d}T12:00:00` : d) : d)

/** "17 Oct 2026" */
export function fmtShortDate(d: Date | string): string {
  const x = toDate(d)
  return `${x.getDate()} ${EN_MONTHS[x.getMonth()]} ${x.getFullYear()}`
}

/** "5 Sep to 5 Dec 2026" (5.2; the year once when both ends share it). */
export function fmtPeriod(start: Date, end: Date): string {
  if (start.getFullYear() === end.getFullYear()) return `${start.getDate()} ${EN_MONTHS[start.getMonth()]} to ${fmtShortDate(end)}`
  return `${fmtShortDate(start)} to ${fmtShortDate(end)}`
}

// ─── Source rows ───────────────────────────────────────────────────────────

export interface BraceletRow {
  timestamp: string
  heart_rate: number | null
  spo2: number | null
  body_temperature: number | null
  systolic?: number | null
  diastolic?: number | null
  /** Not stored yet (BUILD_PLAN item 17): the row shows "—" until it is. */
  hrv?: number | null
}

export interface LabReportRow {
  id: string
  lab_name: string | null
  report_date: string | null
  created_at: string
  file_name: string | null
  file_path?: string | null
  mime_type: string | null
  extraction_status: LabExtractionStatus
}

/** A stored monthly review, as health_reviews holds it (only what the export reads). */
export interface ReviewRow {
  submitted_at: string
  submitted_by: 'INDIVIDUAL' | 'ADMIN_CAREGIVER'
  processing_status: string
  displayed_text_snapshot: {
    en: {
      level: string | null
      recommendations: { title: string; findings: { label: string | null }[] }[]
    }
  } | null
}

/** The 2.6 metrics over the report period (lib/glucose/cgm.ts cgmMetrics). */
export interface GlucoseSummary {
  average: number | null
  tir: number | null
  tbr: number | null
  tar: number | null
  coverage: number | null
}

export interface ReportSource {
  patientName: string
  dateOfBirth: string | null
  gender?: string | null
  phone?: string | null
  /** As logged: chronic_illnesses, then free-text other_conditions. */
  conditions?: string[]
  /** patients.timezone: doses run on the person's clock. */
  timeZone?: string | null
  period: Period
  generatedAt: Date
  bracelet: BraceletRow[]
  medications: Medication[]
  medicationLogs: MedicationLog[]
  medicationChanges: MedicationChange[]
  labReports: LabReportRow[]
  /** Results dated inside the period. */
  labResults: LabResultLike[]
  encounters: Encounter[]
  observations: HealthObservation[]
  /** Appointment reminders (kind = 'appointment'). */
  appointments?: Reminder[]
  /** Completed monthly reviews, any date (14.01: the latest even outside the period). */
  reviews?: ReviewRow[]
  /** Set only for diabetes with eligible CGM data in the period (5, section 3). */
  glucose?: GlucoseSummary | null
  logoDataUri?: string | null
  /**
   * Originals to include: photos as pages; a PDF with `pages` is added after the report
   * (its bytes in `pdfs`, in the same order), one without stays in the app.
   */
  attachments?: { images: { label: string; dataUri: string }[]; documents: { label: string; pages?: number }[]; pdfs?: Uint8Array[] } | null
}

// ─── Wearable measurements ─────────────────────────────────────────────────

export interface WearableRow { label: string; lowest: string; average: string; highest: string }

/** Sensor zeros and impossible values are not readings. */
const PLAUSIBLE = {
  heart_rate: [25, 250], systolic: [50, 260], diastolic: [30, 160], spo2: [70, 100], body_temperature: [30, 45], hrv: [1, 300],
} as const // <30 °C skin = not worn
type WearableKey = keyof typeof PLAUSIBLE

function readings(rows: BraceletRow[], key: WearableKey): number[] {
  const [lo, hi] = PLAUSIBLE[key]
  const out: number[] = []
  for (const r of rows) {
    const v = r[key]
    if (v == null) continue
    const n = Number(v)
    if (Number.isFinite(n) && n >= lo && n <= hi) out.push(n)
  }
  return out
}

/** 1234 → "1,234" without Intl (Hermes builds vary). */
export function fmtInt(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** The six approved rows (5.2), in order. Units in the label; values plain; "—" when there is none. */
const WEARABLES: { key: WearableKey; label: string; show: (n: number) => string }[] = [
  { key: 'heart_rate', label: 'Heart Rate (bpm)', show: (n) => String(Math.round(n)) },
  { key: 'systolic', label: 'Estimated Systolic BP (mmHg)', show: (n) => String(Math.round(n)) },
  { key: 'diastolic', label: 'Estimated Diastolic BP (mmHg)', show: (n) => String(Math.round(n)) },
  { key: 'spo2', label: 'SpO2 (%)', show: (n) => String(Math.round(n)) },
  { key: 'body_temperature', label: 'Skin Temperature (°C)', show: (n) => n.toFixed(1) },
  { key: 'hrv', label: 'HRV (ms)', show: (n) => String(Math.round(n)) },
]

/** Lowest, arithmetic average and highest of each approved metric (5.1); every row is always shown. */
export function wearableRows(rows: BraceletRow[]): WearableRow[] {
  return WEARABLES.map(({ key, label, show }) => {
    const values = readings(rows, key)
    if (values.length === 0) return { label, lowest: DASH, average: DASH, highest: DASH }
    return {
      label,
      lowest: show(Math.min(...values)),
      average: show(values.reduce((sum, v) => sum + v, 0) / values.length),
      highest: show(Math.max(...values)),
    }
  })
}

// ─── Blood glucose summary ─────────────────────────────────────────────────

export interface GlucoseRowOut { label: string; result: string }

export function glucoseRows(g: GlucoseSummary): GlucoseRowOut[] {
  const pct = (n: number | null) => (n == null ? DASH : `${Math.round(n)}%`)
  return [
    { label: 'Average Glucose', result: g.average == null ? DASH : `${Math.round(g.average)} mg/dL` },
    { label: 'Time in Range (70 to 180 mg/dL)', result: pct(g.tir) },
    { label: 'Time Below Range', result: pct(g.tbr) },
    { label: 'Time Above Range', result: pct(g.tar) },
  ]
}

/** "Data coverage: 96.0%." (one decimal: the spec's proposed display precision). */
export const coverageLine = (g: GlucoseSummary) => `Data coverage: ${g.coverage == null ? DASH : `${g.coverage.toFixed(1)}%`}. ${GLUCOSE_NOTE}`

// ─── Medication records ────────────────────────────────────────────────────

export interface MedicationRow {
  id: string
  /** "Lisinopril 10 mg"; "—" in place of an absent dose. */
  nameDose: string
  frequency: string
  /** "96 / 182", or "—" with no eligible scheduled dose. */
  takenOfScheduled: string
  missed: string
  /** "53%", or "—": no denominator means no percentage (5.1). */
  adherence: string
}

export interface PrnRow { id: string; nameDose: string; recorded: number }

function overlaps(m: Medication, p: Period): boolean {
  if (m.status === 'entered_in_error') return false
  const startKey = localDateKey(p.start), endKey = localDateKey(p.end)
  const s = (m.start_date || m.created_at || '').slice(0, 10)
  if (s && s > endKey) return false
  const stop = m.stopped_at ? localDateKey(new Date(m.stopped_at)) : null
  const end = [m.end_date?.slice(0, 10), stop].filter(Boolean).sort()[0] as string | undefined
  if (end && end < startKey) return false
  if (!end && (m.status === 'completed' || m.status === 'stopped')) {
    // A course closed without a date: only if it started inside the period.
    return !!s && s >= startKey
  }
  return true
}

const nameDose = (m: Pick<Medication, 'name' | 'dosage'>) => `${m.name} ${m.dosage?.trim() || DASH}`

/** "Twice daily", "Once every 2 weeks", "Once every month". */
export function frequencyLabel(m: Pick<Medication, 'times' | 'repeat_every' | 'repeat_unit'>): string {
  const n = m.times?.length ?? 0
  if (n === 0) return DASH
  const every = Math.max(1, Number(m.repeat_every) || 1)
  const unit = m.repeat_unit ?? 'day'
  if (unit === 'day' && every === 1) {
    return n === 1 ? 'Once daily' : n === 2 ? 'Twice daily' : n === 3 ? 'Three times daily' : `${n} times daily`
  }
  const times = n === 1 ? 'Once' : n === 2 ? 'Twice' : `${n} times`
  return `${times} every ${every === 1 ? unit : `${every} ${unit}s`}`
}

/**
 * 5.1: scheduled = eligible scheduled doses due in the period whose 24 hour
 * confirmation window has passed; confirmed counts late confirmations too; missed =
 * scheduled − confirmed; adherence = confirmed ÷ scheduled × 100, whole number. The
 * same count as Insights (spec 3.2, weeklyAdherence), on the person's clock, on the
 * schedule in force on each day.
 */
export function medicationRows(src: ReportSource): MedicationRow[] {
  const meds = withScheduleHistory(src.medications.filter((m) => m.status !== 'entered_in_error'), src.medicationChanges)
  return meds
    .filter((m) => !isPrn(m) && overlaps(m, src.period))
    .map((m) => {
      const base = { id: m.id, nameDose: nameDose(m), frequency: frequencyLabel(m) }
      const logs = src.medicationLogs.filter((l) => l.medication_id === m.id)
      const a = m.times?.length ? weeklyAdherence([m], logs, src.period.from, src.period.to, src.generatedAt, src.timeZone ?? undefined) : null
      if (!a) return { ...base, takenOfScheduled: DASH, missed: DASH, adherence: DASH }
      return { ...base, takenOfScheduled: `${fmtInt(a.confirmed)} / ${fmtInt(a.eligible)}`, missed: fmtInt(a.missed), adherence: `${a.pct}%` }
    })
    .sort((a, b) => a.nameDose.localeCompare(b.nameDose))
}

/** 5.1: "PRN: count recorded doses within selected period". */
export function prnRows(src: ReportSource): PrnRow[] {
  const from = src.period.from.getTime(), to = src.period.to.getTime()
  return src.medications
    .filter((m) => m.status !== 'entered_in_error' && isPrn(m) && overlaps(m, src.period))
    .map((m) => ({
      id: m.id,
      nameDose: nameDose(m),
      recorded: src.medicationLogs.filter((l) => {
        if (l.medication_id !== m.id || l.status !== 'taken') return false
        const at = new Date(l.taken_at || l.scheduled_time).getTime()
        return at >= from && at < to
      }).length,
    }))
    .sort((a, b) => a.nameDose.localeCompare(b.nameDose))
}

/** What the Attachments table says about one original PDF. */
export function attachmentNote(pages: number | undefined): string {
  if (!pages) return 'Original PDF kept in the Prevelet app'
  return `Added after this report (${pages} ${pages === 1 ? 'page' : 'pages'})`
}

// ─── Laboratory records ────────────────────────────────────────────────────

export interface LabRow {
  test: string
  latest: string
  unit: string
  /** "12 Oct 2026" */
  date: string
  latestDay: string
}

/**
 * The date printed for a result: when it was collected, else the report's own date, else ''. Never
 * the day the file was uploaded: an old test would look recent to the doctor reading this.
 */
export const printedDay = (r: Pick<LabResultLike, 'collected_on'>, reportDate: string | null | undefined): string =>
  (r.collected_on || reportDate || '').slice(0, 10)

const isNumeric = (r: LabResultLike) => r.readable && r.value_num != null && Number.isFinite(Number(r.value_num))

/**
 * 5.1: the latest result of each comparable test / unit group in the period. A
 * group is one test and the EXACT unit string; no unit means nothing to match on, so
 * each such result stands alone, as does any non-numeric result. Unreadable results
 * stay in the original file. Units are never converted, tests with different names
 * are never assumed equal, and the laboratory's precision is kept as recorded.
 */
export function labRows(src: ReportSource): LabRow[] {
  const imported = new Set(src.labReports.filter(isTrendSource).map((r) => r.id))
  const reportDates = new Map(src.labReports.map((r) => [r.id, r.report_date]))
  const day = (r: LabResultLike) => printedDay(r, reportDates.get(r.report_id))
  const results = src.labResults.filter((r) => imported.has(r.report_id) && r.readable)
  const groups = new Map<string, LabResultLike[]>()
  for (const r of results) {
    const id = r.analyte_code || r.analyte_name
    const key = isNumeric(r) && r.unit ? `${id}|${r.unit}` : `single|${r.id}`
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  const rows: LabRow[] = []
  for (const list of groups.values()) {
    const latest = [...list].sort((a, b) => day(a).localeCompare(day(b)))[list.length - 1]
    rows.push({
      test: analyteByCode(latest.analyte_code)?.en ?? latest.analyte_name,
      latest: String(isNumeric(latest) ? latest.value_num : latest.value_text ?? DASH),
      unit: latest.unit || DASH,
      date: day(latest) ? fmtShortDate(day(latest)) : DASH,
      latestDay: day(latest),
    })
  }
  return rows.sort((a, b) => a.test.localeCompare(b.test) || b.latestDay.localeCompare(a.latestDay))
}

// ─── Events ────────────────────────────────────────────────────────────────

export interface EventRow { at: string; event: string; detail: string }

/** Nights between two 'YYYY-MM-DD' dates (0 = same day). */
export function nightsBetween(admitted: string, discharged: string): number {
  const a = new Date(`${admitted.slice(0, 10)}T12:00:00`), d = new Date(`${discharged.slice(0, 10)}T12:00:00`)
  return Math.max(0, Math.round((d.getTime() - a.getTime()) / 864e5))
}

/**
 * 5.1: recorded actual events within the period, newest first; future and cancelled
 * visits left out. An appointment is an actual event once someone answered that it
 * was attended.
 */
export function eventRows(src: ReportSource): EventRow[] {
  const rows: EventRow[] = []
  const from = src.period.from.getTime(), to = Math.min(src.period.to.getTime(), src.generatedAt.getTime())
  const inside = (at: string | null | undefined) => {
    if (!at) return false
    const t = toDate(at).getTime()
    return t >= from && t < to
  }
  for (const o of src.observations) {
    if (!o.note && !o.photo_url) continue // says nothing a reader could use
    if (!inside(o.created_at)) continue
    rows.push({
      at: o.created_at,
      event: o.log_type === 'symptom' ? 'Symptom' : 'Health Observation',
      detail: [o.note, o.photo_url ? 'Photo attached (in app)' : null].filter(Boolean).join('; '),
    })
  }
  for (const e of src.encounters) {
    if (e.kind === 'emergency') {
      if (!inside(e.visit_at || e.created_at)) continue
      rows.push({ at: e.visit_at || e.created_at, event: 'Emergency Visit', detail: [e.reason, e.description].filter(Boolean).join('; ') || DASH })
    } else {
      const at = e.admitted_on || e.created_at
      if (!inside(at) && !inside(e.discharged_on)) continue
      rows.push({
        at,
        event: 'Hospital Admission',
        detail: [e.reason, e.discharged_on ? `Discharged on ${fmtShortDate(e.discharged_on)}` : null].filter(Boolean).join('; ') || DASH,
      })
    }
  }
  for (const r of src.appointments ?? []) {
    if (r.kind !== 'appointment' || r.status === 'cancelled' || r.attendance !== 'attended') continue
    const at = r.appointment_at || r.due_at
    if (!inside(at)) continue
    rows.push({ at: at!, event: 'Medical Appointment', detail: r.specialty || r.title || DASH })
  }
  return rows.sort((x, y) => toDate(y.at).getTime() - toDate(x.at).getTime())
}

// ─── Monthly Health Review Summary ─────────────────────────────────────────

export interface ReviewBlock { date: string; level: string; source: string; findings: string; recommendations: string | null }

/**
 * Master spec 14 / configuration report_export: only COMPLETED reviews, newest first,
 * the latest 1 or 3 even outside the period, from the stored English snapshot (never
 * recomputed), with the actual source. No raw answers, flags or summaries.
 */
export function reviewBlocks(src: ReportSource): ReviewBlock[] {
  const s = (id: string) => REVIEW_EN[`rev.${id}`]
  return (src.reviews ?? [])
    .filter((r) => r.processing_status === 'COMPLETED' && r.displayed_text_snapshot?.en)
    .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at))
    .slice(0, reviewLimit(src.period.choice))
    .map((r) => {
      const snap = r.displayed_text_snapshot!.en
      const labels = [...new Set(snap.recommendations.flatMap((x) => x.findings.map((f) => f.label)).filter((l): l is string => !!l))]
      const titles = snap.recommendations.map((x) => x.title).filter(Boolean)
      return {
        date: fmtShortDate(r.submitted_at),
        level: snap.level ?? DASH,
        source: `${s('REPORT_SOURCE')} ${s(r.submitted_by === 'ADMIN_CAREGIVER' ? 'REPORT_ADMIN' : 'REPORT_INDIVIDUAL')}`,
        findings: `${s('REPORT_FINDINGS')} ${labels.length ? labels.join(', ') : s('REPORT_NORMAL')}`,
        recommendations: titles.length ? `${s('REPORT_RECOMMENDATIONS')} ${titles.join(', ')}` : null,
      }
    })
}

export interface ComputedReport {
  wearables: WearableRow[]
  glucose: GlucoseRowOut[] | null
  medications: MedicationRow[]
  asNeeded: PrnRow[]
  labs: LabRow[]
  events: EventRow[]
  reviews: ReviewBlock[]
}

export function computeReport(src: ReportSource): ComputedReport {
  return {
    wearables: wearableRows(src.bracelet),
    glucose: src.glucose ? glucoseRows(src.glucose) : null,
    medications: medicationRows(src),
    asNeeded: prnRows(src),
    labs: labRows(src),
    events: eventRows(src),
    reviews: reviewBlocks(src),
  }
}

// ─── HTML ──────────────────────────────────────────────────────────────────

export function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

/** A table block: header row + body rows (the paginator splits long ones and repeats the header). */
function table(head: string[], rows: string[][], cls = ''): string {
  return `<table${cls ? ` class="${cls}"` : ''}><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>`
    + `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`
}

const h2 = (title: string) => `<h2 data-keep>${esc(title)}</h2>`
const h3 = (title: string) => `<h3 data-keep>${esc(title)}</h3>`
const note = (text: string) => `<p class="note">${esc(text)}</p>`
const emptyState = (text: string) => `<p class="empty">${esc(text)}</p>`

/**
 * In-document pagination. Print engines disagree about running headers and footers
 * — WebKit (iOS) prints a `position: fixed` element once, Chromium spills it — so
 * the file flows its top-level blocks into fixed-height A4 page boxes itself,
 * splitting long tables (the header row repeats) and keeping headings with what
 * follows. Each page then carries the header and its true page number. Without
 * scripting the blocks simply stay in one flowing document.
 */
const PAGINATE = `(function(){
  var src = document.getElementById('src'), out = document.getElementById('pages');
  if (!src || !out) return;
  /* Blink prints 1 CSS pt as 1 pt. WebKit (iOS) lays print out at 1.25x the
     paper width, so 1 CSS pt prints as ~1.067 pt and an A4 sheet holds about
     789pt: its page box is shorter, leaving a small bottom margin instead of
     spilling the footer onto the next sheet. */
  var ua = navigator.userAgent || '';
  var blink = (ua.indexOf('Chrome/') >= 0 || ua.indexOf('Chromium/') >= 0) && !/CriOS|EdgiOS|FxiOS/.test(ua);
  document.documentElement.style.setProperty('--page-h', blink ? '828pt' : '776pt');
  var head = document.getElementById('flow-head');
  if (head) head.parentNode.removeChild(head);
  var pages = [], body = null, limit = 0;
  function page(){
    var p = document.createElement('div'); p.className = 'page';
    if (head) { var h = head.cloneNode(true); h.removeAttribute('id'); p.appendChild(h); }
    var b = document.createElement('div'); b.className = 'page-body';
    var f = document.createElement('div'); f.className = 'page-foot';
    p.appendChild(b); p.appendChild(f); out.appendChild(p); pages.push(p);
    body = b; limit = b.clientHeight;
  }
  function over(){ return body.scrollHeight > limit + 1; }
  function keepers(el){ var k = []; var p = el.previousElementSibling; while (p && p.hasAttribute('data-keep')) { k.unshift(p); p = p.previousElementSibling; } return k; }
  function moveToNew(el){ var k = keepers(el); if (k.length === body.children.length - 1) { k = []; } page(); for (var i = 0; i < k.length; i++) body.appendChild(k[i]); body.appendChild(el); }
  function splitTable(t){
    var tb = t.tBodies[0]; if (!tb || tb.rows.length < 2) return null;
    var rest = t.cloneNode(false); if (t.tHead) rest.appendChild(t.tHead.cloneNode(true));
    var rb = document.createElement('tbody'); rest.appendChild(rb);
    while (over() && tb.rows.length > 1) rb.insertBefore(tb.rows[tb.rows.length - 1], rb.firstChild);
    return rb.rows.length ? rest : null;
  }
  page();
  var blocks = Array.prototype.slice.call(src.children), breakNext = false;
  for (var i = 0; i < blocks.length; i++) {
    var el = blocks[i];
    if ((breakNext || el.hasAttribute('data-break-before')) && body.children.length) page();
    breakNext = el.hasAttribute('data-break-after');
    body.appendChild(el);
    var guard = 0;
    while (over() && guard++ < 200) {
      if (el.tagName === 'TABLE') {
        var rest = splitTable(el);
        if (rest && !over()) { page(); body.appendChild(rest); el = rest; continue; }
        if (rest) { var tb = el.tBodies[0]; while (rest.tBodies[0].rows.length) tb.appendChild(rest.tBodies[0].rows[0]); }
      }
      if (body.children.length > 1 && !(keepers(el).length === body.children.length - 1)) { moveToNew(el); continue; }
      break; /* taller than a page on its own: leave it */
    }
  }
  for (var j = 0; j < pages.length; j++) {
    pages[j].lastChild.innerHTML = '<span>' + (j + 1) + '</span>';
  }
  src.parentNode.removeChild(src);
  document.documentElement.className += ' paged';
})();`

/** The page header every Prevelet document carries: the mark, then the document name, period and date. */
export function documentHead(logo: string, docName: string, period: string, generated: string): string {
  return `<header id="flow-head" class="page-head">
      <div class="brand">${logo}</div>
      <div class="head-r"><div>${esc(docName)}</div><div>Reporting period: ${esc(period)}</div><div>Generated: ${esc(generated)}</div></div>
    </header>`
}

/**
 * The A4 document shell shared by the physician export and the blood glucose
 * export: the approved palette and type, the in-document paginator, page header
 * on every page and a page number (5: no slogan, corner label or decorative footer).
 */
export function documentHtml(title: string, head: string, blocks: string[], extraCss = ''): string {
  const C = REPORT_COLORS
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: ${C.paper}; }
  body { color: ${C.ink}; font-family: -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif; font-size: 10.5pt; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  #src { padding: 36pt 40pt; }
  .page { position: relative; height: var(--page-h, 776pt); padding: 30pt 40pt 0; display: flex; flex-direction: column; overflow: hidden; page-break-after: always; break-after: page; }
  .page:last-child { page-break-after: auto; break-after: auto; }
  .page-head { flex: 0 0 auto; display: flex; align-items: flex-start; justify-content: space-between; padding-bottom: 8pt; margin-bottom: 8pt; border-bottom: 1pt solid ${C.accent}; }
  .brand { display: flex; align-items: center; }
  .logo { height: 18pt; width: auto; display: block; margin-right: 5pt; }
  .wordmark { font-size: 14pt; font-weight: 600; }
  .head-r { text-align: right; font-size: 8.5pt; line-height: 1.3; color: ${C.muted}; }
  .page-body { flex: 1 1 auto; min-height: 0; overflow: hidden; }
  .page-foot { flex: 0 0 auto; height: 30pt; display: flex; justify-content: center; align-items: center; font-size: 8pt; color: ${C.muted}; }
  h2 { font-size: 12pt; font-weight: 600; color: ${C.ink}; margin: 14pt 0 6pt; }
  .page-body > h2:first-child { margin-top: 2pt; }
  h3 { font-size: 10.5pt; font-weight: 600; margin: 8pt 0 4pt; }
  table { width: 100%; border-collapse: collapse; margin: 2pt 0 4pt; font-size: 10pt; }
  th { text-align: left; font-weight: 600; font-size: 9pt; color: ${C.muted}; background: ${C.wash}; border-bottom: 0.75pt solid ${C.rule}; padding: 4pt 6pt; }
  td { border-bottom: 0.5pt solid ${C.rule}; padding: 5pt 6pt; vertical-align: top; }
  tr { page-break-inside: avoid; break-inside: avoid; }
  .identity td { font-weight: 600; }
  .numbers td:first-child, .meds td:first-child { font-weight: 600; }
  .events td:first-child { white-space: nowrap; }
  .line { font-size: 9.5pt; margin: 3pt 0; white-space: pre-wrap; }
  .snapshot, .plain { margin: 0 0 4pt; line-height: 1.4; }
  .empty { margin: 0 0 4pt; color: ${C.muted}; }
  .note { font-size: 8.5pt; color: ${C.muted}; margin: 3pt 0 6pt; line-height: 1.35; }
  .attach img { max-width: 100%; max-height: 620pt; display: block; margin: 0 auto; }${extraCss}
</style></head><body>
<div id="src">
${head}
${blocks.join('\n')}
</div>
<div id="pages"></div>
<script>${PAGINATE}</script>
</body></html>`
}

export function buildReportHtml(src: ReportSource, computed: ComputedReport = computeReport(src)): string {
  const generated = fmtShortDate(src.generatedAt)
  const period = fmtPeriod(src.period.start, src.period.end)
  const age = ageFrom(src.dateOfBirth, src.generatedAt)
  const sex = src.gender ? src.gender.charAt(0).toUpperCase() + src.gender.slice(1) : NOT_RECORDED
  const conditions = (src.conditions ?? []).map((c) => c.trim()).filter(Boolean)
  const blocks: string[] = []

  const logo = `${src.logoDataUri ? `<img class="logo" src="${src.logoDataUri}" alt="">` : ''}<span class="wordmark">PREVELET</span>`
  const head = documentHead(logo, 'Health Report', period, generated)

  // 1 Patient Information (always). No Patient ID or allergy line; the period and
  // date are in the header only.
  blocks.push(h2('Patient Information'))
  blocks.push(table(['Full Name', 'Age', 'Sex', 'Mobile Number'], [[
    esc(src.patientName || NOT_RECORDED),
    esc(age != null ? `${age} years` : NOT_RECORDED),
    esc(sex),
    esc(src.phone || NOT_RECORDED),
  ]], 'identity'))
  blocks.push(h3('Recorded Health Conditions'))
  blocks.push(`<p class="plain">${esc(conditions.length ? conditions.join(', ') : NOT_RECORDED)}</p>`)

  // 2 Wearable Measurements (always; "—" for a missing value).
  blocks.push(h2('Wearable Measurements'))
  blocks.push(table(['Measurement', 'Lowest', 'Average', 'Highest'], computed.wearables.map((w) => [esc(w.label), esc(w.lowest), esc(w.average), esc(w.highest)]), 'numbers'))
  blocks.push(note(WEARABLE_NOTE))

  // 3 Blood Glucose Summary (diabetes and eligible CGM data only).
  if (computed.glucose && src.glucose) {
    blocks.push(h2('Blood Glucose Summary'))
    blocks.push(table(['Measurement', 'Result'], computed.glucose.map((g) => [esc(g.label), esc(g.result)]), 'numbers'))
    blocks.push(note(coverageLine(src.glucose)))
  }

  // 4 Medication Records & Adherence (if any; PRN separate).
  if (computed.medications.length > 0 || computed.asNeeded.length > 0) {
    blocks.push(h2('Medication Records & Adherence'))
    if (computed.medications.length > 0) {
      blocks.push(table(['Medication & Dose', 'Frequency', 'Taken / Scheduled', 'Missed', 'Adherence'], computed.medications.map((m) => [
        esc(m.nameDose), esc(m.frequency), esc(m.takenOfScheduled), esc(m.missed), esc(m.adherence),
      ]), 'meds'))
    }
    if (computed.asNeeded.length > 0) {
      blocks.push(h3('As Needed Medications (PRN)'))
      blocks.push(table(['Medication & Dose', 'Recorded Doses'], computed.asNeeded.map((m) => [esc(m.nameDose), esc(fmtInt(m.recorded))]), 'meds'))
    }
    blocks.push(note(ADHERENCE_NOTE))
  }

  // 5 Laboratory Records (if any). No trend charts in the export (spec 5 lists the records only).
  if (computed.labs.length > 0) {
    blocks.push(h2('Laboratory Records'))
    blocks.push(table(['Test', 'Latest Result', 'Unit', 'Date'], computed.labs.map((l) => [esc(l.test), esc(l.latest), esc(l.unit), esc(l.date)])))
  }

  // 6 Recorded Health Events & Visits (hidden if none).
  if (computed.events.length > 0) {
    blocks.push(h2('Recorded Health Events & Visits'))
    blocks.push(table(['Date', 'Event', 'Details'], computed.events.map((e) => [esc(fmtShortDate(e.at)), esc(e.event), esc(e.detail)]), 'events'))
    blocks.push(note(EVENTS_NOTE))
  }

  // Original attachments, when asked for (kept with the records, before the closing block).
  if (src.attachments && (src.attachments.images.length || src.attachments.documents.length)) {
    if (src.attachments.documents.length) {
      blocks.push(h2('Attachments'))
      blocks.push(table(['Document', 'Note'], src.attachments.documents.map((doc) => [esc(doc.label), attachmentNote(doc.pages)])))
    }
    for (const im of src.attachments.images) {
      blocks.push(`<div class="attach" data-break-before><h2>Attachment</h2><p class="note">${esc(im.label)}</p><img src="${im.dataUri}" alt=""></div>`)
    }
  }

  // 7 Monthly Health Review Summary (hidden if no completed review).
  if (computed.reviews.length > 0) {
    blocks.push(h2(REVIEW_EN['rev.REPORT_SECTION']))
    blocks.push(note(REVIEW_EN['rev.REPORT_DISCLAIMER']))
    for (const r of computed.reviews) {
      blocks.push(`<div class="review"><p class="review-date">${esc(r.date)}</p><p class="review-level">${esc(r.level)}</p>`
        + `<p class="line">${esc(r.source)}</p><p class="line">${esc(r.findings)}</p>`
        + (r.recommendations ? `<p class="line">${esc(r.recommendations)}</p>` : '') + '</div>')
    }
  }

  // 8 Information & Limitations: always the last thing in the file.
  blocks.push(h2('Information & Limitations'))
  for (const para of LIMITATIONS) blocks.push(`<p class="plain">${esc(para)}</p>`)

  return documentHtml('Prevelet health report', head, blocks, `
  .review { margin: 0 0 8pt; padding-bottom: 6pt; border-bottom: 0.5pt solid ${REPORT_COLORS.rule}; }
  .review-date { font-size: 9pt; color: ${REPORT_COLORS.muted}; margin: 0 0 2pt; }
  .review-level { font-weight: 600; margin: 0 0 2pt; }`)
}
