/**
 * The physician export (founder's Patient exported file sample, Layout rules and
 * Engineering rules, Nov 2026) — ONE locked English A4 template, whatever the app
 * language. Pure: it receives already-loaded rows (lib/records/reportData.ts loads
 * them) and returns HTML for expo-print, so every figure here is unit-tested.
 *
 * In order: Patient information · Health snapshot (at most three fixed factual
 * statements, no AI) · Wearable measurements (lowest, arithmetic average, highest)
 * · Medication records and adherence · Laboratory records · Patient-recorded events
 * and visits · Information and limitations.
 *
 * It states what was recorded and nothing more: no diagnosis, advice, risk or
 * normal / abnormal labels, and no direction words on lab results (Lab trend SFDA
 * note). Daily and monthly check-ins are excluded. A field with no data says "Not
 * recorded"; nothing is guessed. Readings marked unreliable never reach this file
 * (the loader selects reliable only).
 *
 * Unconfirmed doses count as missed in the percentage here, as a logging metric,
 * and the file says so. That applies to this file only: the app never labels a dose
 * missed by itself.
 */
import type { Medication, MedicationLog, MedicationChange, Encounter, HealthObservation, LabExtractionStatus } from '../../types/database'
import { adherenceSummary, isCurrent, isPrn, withScheduleHistory } from '../meds/doses'
import { ageFrom, addMonths, localDateKey, startOfDay, addDays } from '../dates'
import { analyteByCode } from './analytes'
import { resultDay, type LabResultLike } from './labTemplate'

export const REPORT_TEMPLATE_VERSION = 'physician-export-v1.0-2026-11'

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

// The approved wording, fixed.
export const NOT_RECORDED = 'Not recorded'
export const WEARABLE_NOTE = 'Summary values use available valid readings / daily records in the selected period.'
export const ADHERENCE_NOTE = 'A scheduled dose with no Taken confirmation is counted as missed in the recorded adherence percentage. This does not establish whether the medicine was actually ingested. PRN medicines are listed without adherence percentages.'
export const LAB_NOTE = 'Only matching test names with identical recorded units are compared. No interpretation.'
export const NO_LABS = 'No laboratory results recorded during selected period'
export const DISCLAIMER = 'Prevelet records and shares entered information, which may be incomplete or inaccurate. Wearable measurements have limitations. Refer to original laboratory files. Prevelet does not provide medical care, diagnosis or treatment or replace qualified healthcare professionals.'
export const FOOTER_TEXT = 'PREVELET  •  YOUR HEALTH. OUR PRIORITY.'

// ─── Reporting period ──────────────────────────────────────────────────────

export type PeriodChoice = '3m' | '6m' | '1y' | 'custom'

export interface Period {
  /** First day (local midnight). */
  start: Date
  /** Last day (local midnight) — inclusive. */
  end: Date
  /** Query bounds: [from, to). */
  from: Date
  to: Date
}

/**
 * The period for a choice. Presets end today; a custom period is any valid
 * interval of whole days with start ≤ end and end not after today. Returns
 * null for an invalid custom period.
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
  } else {
    const months = choice === '3m' ? 3 : choice === '6m' ? 6 : 12
    start = startOfDay(addMonths(today, -months))
  }
  return { start, end, from: start, to: addDays(end, 1) }
}

/** Whole local days in the period, inclusive. */
export function daysInPeriod(p: Pick<Period, 'start' | 'end'>): number {
  let n = 0
  for (let d = new Date(p.start); d.getTime() <= p.end.getTime(); d = addDays(d, 1)) n++
  return n
}

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A 'YYYY-MM-DD' stays that calendar day; anything longer is an instant, shown locally. */
const toDate = (d: Date | string) => (typeof d === 'string' ? new Date(d.length === 10 ? `${d}T12:00:00` : d) : d)

/** "17 Oct 2026" */
export function fmtShortDate(d: Date | string): string {
  const x = toDate(d)
  return `${x.getDate()} ${EN_MONTHS[x.getMonth()]} ${x.getFullYear()}`
}

/** "24 Apr - 24 Oct 2026" (the year once when both ends share it). */
export function fmtPeriod(start: Date, end: Date): string {
  if (start.getFullYear() === end.getFullYear()) return `${start.getDate()} ${EN_MONTHS[start.getMonth()]} - ${fmtShortDate(end)}`
  return `${fmtShortDate(start)} - ${fmtShortDate(end)}`
}

// ─── Source rows ───────────────────────────────────────────────────────────

export interface BraceletRow {
  timestamp: string
  heart_rate: number | null
  spo2: number | null
  body_temperature: number | null
  steps?: number | null
  sleep_minutes?: number | null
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
  logoDataUri?: string | null
  attachments?: { images: { label: string; dataUri: string }[]; documents: { label: string }[] } | null
}

// ─── Wearable measurements ─────────────────────────────────────────────────

export interface WearableRow { label: string; lowest: string; average: string; highest: string }

/** Sensor zeros and impossible values are not readings. */
const PLAUSIBLE = { heart_rate: [25, 250], spo2: [70, 100], body_temperature: [30, 45] } as const // <30 °C skin = not worn

function readings(rows: BraceletRow[], key: keyof typeof PLAUSIBLE): number[] {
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

/**
 * Steps and sleep are per day or night, not spot readings: each recorded day's
 * total is its highest value (they accumulate through the day). A zero means the
 * band wasn't worn, not a day of no steps, so it isn't a record.
 */
export function dailyTotals(rows: BraceletRow[], key: 'steps' | 'sleep_minutes'): number[] {
  const byDay = new Map<string, number>()
  for (const r of rows) {
    const n = Number(r[key])
    if (r[key] == null || !Number.isFinite(n) || n <= 0) continue
    const day = localDateKey(new Date(r.timestamp))
    byDay.set(day, Math.max(byDay.get(day) ?? 0, n))
  }
  return [...byDay.values()]
}

/** 1234 → "1,234" without Intl (Hermes builds vary). */
export function fmtInt(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function wearableRow(label: string, values: number[], show: (n: number) => string): WearableRow | null {
  if (values.length === 0) return null
  return {
    label,
    lowest: show(Math.min(...values)),
    average: show(values.reduce((sum, v) => sum + v, 0) / values.length),
    highest: show(Math.max(...values)),
  }
}

/** Lowest, arithmetic average and highest of each metric with data. Others are hidden. */
export function wearableRows(rows: BraceletRow[]): WearableRow[] {
  const list = [
    wearableRow('Heart rate', readings(rows, 'heart_rate'), (n) => `${Math.round(n)} bpm`),
    wearableRow('SpO2', readings(rows, 'spo2'), (n) => `${Math.round(n)}%`),
    wearableRow('Skin temperature', readings(rows, 'body_temperature'), (n) => `${n.toFixed(1)} °C`),
    wearableRow('Steps / day', dailyTotals(rows, 'steps'), fmtInt),
    wearableRow('Sleep / night', dailyTotals(rows, 'sleep_minutes').map((m) => m / 60), (n) => `${n.toFixed(1)} h`),
  ]
  return list.filter((r): r is WearableRow => r !== null)
}

// ─── Medication records ────────────────────────────────────────────────────

export interface MedicationRow {
  id: string
  name: string
  dose: string
  schedule: string
  /** "160 / 184", or "—" when there is no valid schedule to count against. */
  takenOfScheduled: string
  /** "87%", or "N/A". */
  adherence: string
}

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

function scheduleLabel(times: string[] | null | undefined): string {
  const n = times?.length ?? 0
  return n === 0 ? NOT_RECORDED : n === 1 ? 'Once daily' : n === 2 ? 'Twice daily' : n === 3 ? 'Three times daily' : `${n} times daily`
}

/**
 * Adherence = 100 × scheduled doses marked Taken ÷ scheduled doses due in the
 * period. Late doses were taken; skipped and unconfirmed doses stay in the
 * denominator only. Each dose counts once however many confirmations it has. With
 * no valid schedule there is no denominator to guess, so the answer is N/A.
 */
export function medicationRows(src: ReportSource): MedicationRow[] {
  const meds = withScheduleHistory(src.medications.filter((m) => m.status !== 'entered_in_error'), src.medicationChanges)
  return meds
    .filter((m) => !isPrn(m) && overlaps(m, src.period))
    .map((m) => {
      const base = { id: m.id, name: m.name, dose: m.dosage || NOT_RECORDED, schedule: scheduleLabel(m.times) }
      if (!m.times?.length) return { ...base, takenOfScheduled: '—', adherence: 'N/A' }
      const logs = src.medicationLogs.filter((l) => l.medication_id === m.id)
      const s = adherenceSummary([m], logs, src.period.from, src.period.to, src.generatedAt, src.timeZone ?? undefined)
      return {
        ...base,
        takenOfScheduled: `${fmtInt(s.taken)} / ${fmtInt(s.scheduled)}`,
        adherence: s.scheduled > 0 ? `${Math.round((s.taken / s.scheduled) * 100)}%` : 'N/A',
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

// ─── Laboratory records ────────────────────────────────────────────────────

export interface LabRow {
  test: string
  /** "110 (17 Oct)" */
  latest: string
  previous: string
  unit: string
  range: string
  latestDay: string
}

/** A lab report someone uploaded, as opposed to results typed in with no file. */
export const isImportedLabReport = (r: Pick<LabReportRow, 'file_name' | 'file_path'>) => !!(r.file_name || r.file_path)

function printedRange(r: LabResultLike): string {
  if (r.ref_low != null && r.ref_high != null) return `${r.ref_low}-${r.ref_high}`
  if (r.ref_high != null) return `≤ ${r.ref_high}`
  if (r.ref_low != null) return `≥ ${r.ref_low}`
  return r.ref_text || 'Not provided'
}

const isNumeric = (r: LabResultLike) => r.readable && r.value_num != null && Number.isFinite(Number(r.value_num))

/**
 * One row per test and EXACT unit string, oldest to newest by specimen date. Only
 * then may two results sit on one line. No unit means nothing to match on, so each
 * such result stands alone, as does any non-numeric result. Unreadable results stay
 * in the original file. Units are never converted and tests with different names
 * are never assumed equal.
 */
export function labRows(src: ReportSource): LabRow[] {
  // "110 (17 Oct)": the year only when it isn't the year the period ends in.
  const dated = (value: unknown, r: LabResultLike) => {
    const day = toDate(resultDay(r))
    const when = day.getFullYear() === src.period.end.getFullYear() ? `${day.getDate()} ${EN_MONTHS[day.getMonth()]}` : fmtShortDate(day)
    return `${value} (${when})`
  }
  const imported = new Set(src.labReports.filter(isImportedLabReport).map((r) => r.id))
  const results = src.labResults.filter((r) => imported.has(r.report_id) && r.readable)
  const groups = new Map<string, LabResultLike[]>()
  for (const r of results) {
    const id = r.analyte_code || r.analyte_name
    const key = isNumeric(r) && r.unit ? `${id}|${r.unit}` : `single|${r.id}`
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  const rows: LabRow[] = []
  for (const list of groups.values()) {
    const sorted = [...list].sort((a, b) => resultDay(a).localeCompare(resultDay(b)))
    const latest = sorted[sorted.length - 1]
    const previous = sorted.length > 1 ? sorted[sorted.length - 2] : null
    rows.push({
      test: analyteByCode(latest.analyte_code)?.en ?? latest.analyte_name,
      latest: dated(isNumeric(latest) ? latest.value_num : latest.value_text ?? '—', latest),
      previous: previous ? dated(previous.value_num, previous) : '—',
      unit: latest.unit || '—',
      range: printedRange(latest),
      latestDay: resultDay(latest),
    })
  }
  return rows.sort((a, b) => b.latestDay.localeCompare(a.latestDay) || a.test.localeCompare(b.test))
}

// ─── Events ────────────────────────────────────────────────────────────────

export interface EventRow { at: string; category: string; detail: string }

/** Nights between two 'YYYY-MM-DD' dates (0 = same day). */
export function nightsBetween(admitted: string, discharged: string): number {
  const a = new Date(`${admitted.slice(0, 10)}T12:00:00`), d = new Date(`${discharged.slice(0, 10)}T12:00:00`)
  return Math.max(0, Math.round((d.getTime() - a.getTime()) / 864e5))
}

/** Patient-entered observations, emergency visits and admissions, oldest first, as recorded. */
export function eventRows(src: ReportSource): EventRow[] {
  const rows: EventRow[] = []
  for (const o of src.observations) {
    if (!o.note && !o.photo_url) continue // says nothing a reader could use
    rows.push({
      at: o.created_at,
      category: o.log_type === 'symptom' ? 'Symptom' : 'Health observation',
      detail: [o.note, o.photo_url ? 'Photo attached (in app)' : null].filter(Boolean).join('; '),
    })
  }
  for (const e of src.encounters) {
    if (e.kind === 'emergency') {
      rows.push({
        at: e.visit_at || e.created_at,
        category: 'Emergency visit',
        detail: [e.reason, e.description || 'outcome not logged'].filter(Boolean).join('; '),
      })
    } else {
      const nights = e.admitted_on && e.discharged_on ? nightsBetween(e.admitted_on, e.discharged_on) : null
      rows.push({
        at: e.admitted_on || e.created_at,
        category: 'Hospital admission',
        detail: [
          e.reason,
          e.discharged_on ? `Discharged ${fmtShortDate(e.discharged_on)}` : 'discharge not logged',
          nights == null ? null : nights === 0 ? 'same day' : `${nights} ${nights === 1 ? 'night' : 'nights'}`,
        ].filter(Boolean).join('; '),
      })
    }
  }
  return rows.sort((x, y) => toDate(x.at).getTime() - toDate(y.at).getTime())
}

// ─── Snapshot ──────────────────────────────────────────────────────────────

/** Her three statements: current medicine names, latest lab record, wearable data. */
export function snapshotStatements(src: ReportSource, wearables: WearableRow[]): string[] {
  const names = src.medications
    .filter((m) => isCurrent(m, src.generatedAt, src.timeZone ?? undefined))
    .map((m) => m.name)
    .sort((a, b) => a.localeCompare(b))
  const imported = new Set(src.labReports.filter(isImportedLabReport).map((r) => r.id))
  const latestLab = src.labResults.filter((r) => imported.has(r.report_id)).map((r) => resultDay(r)).filter(Boolean).sort().pop()
  return [
    names.length ? `Active medications: ${names.join(', ')}.` : 'No active medications recorded.',
    latestLab ? `Latest imported laboratory record: ${fmtShortDate(latestLab)}.` : `${NO_LABS}.`,
    wearables.length ? 'Wearable measurements are available within the selected period.' : 'No wearable measurements are recorded within the selected period.',
  ]
}

export interface ComputedReport {
  snapshot: string[]
  wearables: WearableRow[]
  medications: MedicationRow[]
  asNeeded: Medication[]
  labs: LabRow[]
  /** An imported report here couldn't be fully read, so the list may be incomplete. */
  labsIncomplete: boolean
  events: EventRow[]
}

export function computeReport(src: ReportSource): ComputedReport {
  const wearables = wearableRows(src.bracelet)
  const imported = src.labReports.filter(isImportedLabReport)
  const importedIds = new Set(imported.map((r) => r.id))
  return {
    snapshot: snapshotStatements(src, wearables),
    wearables,
    medications: medicationRows(src),
    asNeeded: src.medications.filter((m) => isPrn(m) && overlaps(m, src.period)).sort((a, b) => a.name.localeCompare(b.name)),
    labs: labRows(src),
    labsIncomplete: imported.some((r) => r.extraction_status === 'partial' || r.extraction_status === 'unreadable')
      || src.labResults.some((r) => importedIds.has(r.report_id) && !r.readable),
    events: eventRows(src),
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
    pages[j].lastChild.innerHTML = '<span>' + FOOT + '</span><span>' + (j + 1) + '</span>';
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
 * on every page, page numbers and the footer.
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
  .page-foot { flex: 0 0 auto; height: 30pt; display: flex; justify-content: space-between; align-items: center; border-top: 0.75pt solid ${C.rule}; font-size: 8pt; color: ${C.muted}; letter-spacing: 0.3pt; }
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
<script>var FOOT = ${JSON.stringify(esc(FOOTER_TEXT))};${PAGINATE}</script>
</body></html>`
}

export function buildReportHtml(src: ReportSource, computed: ComputedReport = computeReport(src)): string {
  const generated = fmtShortDate(src.generatedAt)
  const period = fmtPeriod(src.period.start, src.period.end)
  const age = ageFrom(src.dateOfBirth, src.generatedAt)
  const sex = src.gender ? src.gender.charAt(0).toUpperCase() + src.gender.slice(1) : NOT_RECORDED
  const conditions = (src.conditions ?? []).map((c) => c.trim()).filter(Boolean)
  const blocks: string[] = []

  // Until the founder's approved logo file arrives: the app's mark and the name.
  const logo = `${src.logoDataUri ? `<img class="logo" src="${src.logoDataUri}" alt="">` : ''}<span class="wordmark">Prevelet</span>`
  const head = documentHead(logo, 'PHYSICIAN EXPORT V1.0', period, generated)

  // Patient information
  blocks.push(h2('Patient information'))
  blocks.push(table(['Name', 'Age', 'Sex', 'Mobile'], [[
    esc(src.patientName || NOT_RECORDED),
    esc(age != null ? `${age} years` : NOT_RECORDED),
    esc(sex),
    esc(src.phone || NOT_RECORDED),
  ]], 'identity'))
  blocks.push(`<p class="line">Patient ID: ${NOT_RECORDED}   |   Reporting period: ${esc(period)}   |   Generated: ${esc(generated)}</p>`)
  blocks.push(`<p class="line">Recorded conditions: ${conditions.length ? esc(conditions.join('; ')) : NOT_RECORDED}. Allergies: ${NOT_RECORDED}.</p>`)

  // Health snapshot
  blocks.push(h2('Health snapshot'))
  blocks.push(`<p class="snapshot">${computed.snapshot.map(esc).join(' ')}</p>`)

  // Wearable measurements
  blocks.push(h2('Wearable measurements'))
  if (computed.wearables.length > 0) {
    blocks.push(table(['Measurement', 'Lowest', 'Average', 'Highest'], computed.wearables.map((w) => [esc(w.label), esc(w.lowest), esc(w.average), esc(w.highest)]), 'numbers'))
    blocks.push(note(WEARABLE_NOTE))
  } else {
    blocks.push(emptyState(NOT_RECORDED))
  }

  // Medication records and adherence
  blocks.push(h2('Medication records and adherence'))
  if (computed.medications.length > 0) {
    blocks.push(table(['Medication', 'Dose', 'Schedule', 'Taken / scheduled', 'Adherence'], computed.medications.map((m) => [
      esc(m.name), esc(m.dose), esc(m.schedule), esc(m.takenOfScheduled), esc(m.adherence),
    ]), 'meds'))
  }
  if (computed.asNeeded.length > 0) {
    blocks.push(h3('As needed (PRN)'))
    blocks.push(table(['Medication', 'Dose', 'Schedule'], computed.asNeeded.map((m) => [esc(m.name), esc(m.dosage || NOT_RECORDED), 'As needed'])))
  }
  if (computed.medications.length > 0 || computed.asNeeded.length > 0) blocks.push(note(ADHERENCE_NOTE))
  else blocks.push(emptyState(NOT_RECORDED))

  // Laboratory records
  blocks.push(h2('Laboratory records'))
  if (computed.labs.length > 0) {
    blocks.push(table(['Test', 'Latest (date)', 'Previous (date)', 'Unit', 'Reference range'], computed.labs.map((l) => [
      esc(l.test), esc(l.latest), esc(l.previous), esc(l.unit), esc(l.range),
    ])))
    blocks.push(note(LAB_NOTE))
  } else {
    blocks.push(emptyState(NO_LABS))
  }
  if (computed.labsIncomplete) blocks.push(note('Some results could not be read and remain in the original laboratory files.'))

  // Patient-recorded events and visits
  blocks.push(h2('Patient-recorded events and visits'))
  if (computed.events.length > 0) {
    blocks.push(table(['Date', 'Category', 'Recorded detail'], computed.events.map((e) => [esc(fmtShortDate(e.at)), esc(e.category), esc(e.detail)]), 'events'))
  } else {
    blocks.push(emptyState(NOT_RECORDED))
  }

  // Original attachments, when asked for.
  if (src.attachments && (src.attachments.images.length || src.attachments.documents.length)) {
    if (src.attachments.documents.length) {
      blocks.push(h2('Attachments'))
      blocks.push(table(['Document', 'Note'], src.attachments.documents.map((doc) => [esc(doc.label), 'Original PDF kept in the Prevelet app'])))
    }
    for (const im of src.attachments.images) {
      blocks.push(`<div class="attach" data-break-before><h2>Attachment</h2><p class="note">${esc(im.label)}</p><img src="${im.dataUri}" alt=""></div>`)
    }
  }

  // Information and limitations: always the last thing in the file.
  blocks.push(h2('Information and limitations'))
  blocks.push(`<p class="plain">${esc(DISCLAIMER)}</p>`)

  return documentHtml('Prevelet physician export', head, blocks)
}
