/**
 * Loads one patient's records for a reporting period and turns them into the
 * physician export (lib/records/physicianReport.ts builds the HTML), then
 * prints it to an A4 PDF and hands it to the share sheet.
 *
 * Only RELIABLE bracelet readings are read (quality = 'reliable'): unverified
 * extremes and artefacts never reach a physician document. Daily check-ins are not
 * read at all: the export excludes them. Completed monthly reviews are read from
 * their stored snapshots (master spec 14).
 */
import { Platform } from 'react-native'
import { supabase } from '../supabase'
import type {
  Patient, Medication, MedicationLog, MedicationChange, Encounter, HealthObservation, LabResult, Reminder,
} from '../../types/database'
import {
  buildReportHtml, computeReport, printedDay,
  type Period, type ReportSource, type BraceletRow, type LabReportRow, type ReviewRow, type GlucoseSummary,
} from './physicianReport'
import { CGM_METRICS_ENABLED, CGM_RANGE, CGM_SLOT_MINUTES, cgmMetrics } from '../glucose/cgm'
import { hasDiabetes } from '../account/conditions'
import { buildGlucoseHtml, type GlucoseRow, type GlucoseSource } from './glucoseReport'
import { localDateKey } from '../dates'
import { isImage, storedImageDataUri, signedUrl, RecordsError } from './files'
import { MAX_ATTACHED_PAGES, appendPdfs, pdfPageCount } from './pdfAttach'

const PAGE = 1000
const MAX_ROWS = 50_000

/** Page through a PostgREST query (the API returns at most 1000 rows a call). */
async function all<T>(make: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await make(from, from + PAGE - 1)
    if (error) throw new RecordsError('read')
    const rows = (data as T[]) ?? []
    out.push(...rows)
    if (rows.length < PAGE) break
  }
  return out
}

async function logoDataUri(): Promise<string | null> {
  try {
    const { Asset } = require('expo-asset') as typeof import('expo-asset')
    const asset = Asset.fromModule(require('../../assets/images/brand-mark.png'))
    await asset.downloadAsync()
    if (Platform.OS === 'web') {
      const blob = await (await fetch(asset.uri)).blob()
      return await new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result))
        r.onerror = () => reject(r.error)
        r.readAsDataURL(blob)
      })
    }
    if (!asset.localUri) return null
    const { File } = require('expo-file-system') as typeof import('expo-file-system')
    return `data:image/png;base64,${await new File(asset.localUri).base64()}`
  } catch (e) {
    console.warn('[report] logo unavailable:', e)
    return null
  }
}

export async function loadReportSource(patient: Patient, period: Period, includeAttachments: boolean): Promise<ReportSource> {
  const pid = patient.id
  const fromIso = period.from.toISOString(), toIso = period.to.toISOString()

  const [profile, bracelet, meds, logs, changes, reports, encounters, observations, results, appointments, reviews] = await Promise.all([
    supabase.from('profiles').select('name, phone').eq('id', patient.profile_id).maybeSingle(),
    all<BraceletRow>((a, b) => supabase.from('bracelet_readings')
      .select('timestamp, heart_rate, spo2, body_temperature, systolic, diastolic')
      .eq('patient_id', pid).eq('quality', 'reliable')
      .gte('timestamp', fromIso).lt('timestamp', toIso).order('timestamp', { ascending: true }).range(a, b)),
    supabase.from('medications').select('*').eq('patient_id', pid),
    all<MedicationLog>((a, b) => supabase.from('medication_logs').select('*')
      .eq('patient_id', pid).gte('scheduled_time', new Date(period.from.getTime() - 864e5).toISOString())
      .lt('scheduled_time', new Date(period.to.getTime() + 864e5).toISOString()).range(a, b)),
    supabase.from('medication_changes').select('*').eq('patient_id', pid).gte('effective_at', fromIso).lt('effective_at', toIso),
    supabase.from('lab_reports').select('id, lab_name, report_date, created_at, file_name, file_path, mime_type, extraction_status').eq('patient_id', pid),
    supabase.from('encounters').select('*').eq('patient_id', pid),
    supabase.from('health_logs').select('*').eq('patient_id', pid).in('log_type', ['observation', 'symptom'])
      .gte('created_at', fromIso).lt('created_at', toIso).order('created_at', { ascending: true }),
    // Newest first: the API returns 1,000 rows at most, and a history report can hold hundreds.
    supabase.from('lab_results').select('*').eq('patient_id', pid).order('collected_on', { ascending: false, nullsFirst: true }).limit(1000),
    supabase.from('reminders').select('*').eq('patient_id', pid).eq('kind', 'appointment').eq('attendance', 'attended')
      .gte('appointment_at', fromIso).lt('appointment_at', toIso),
    // The latest completed reviews, even outside the period (14.01); at most 3 are shown.
    supabase.from('health_reviews').select('submitted_at, submitted_by, processing_status, displayed_text_snapshot')
      .eq('patient_id', pid).eq('processing_status', 'COMPLETED').order('submitted_at', { ascending: false }).limit(3),
  ])
  for (const r of [meds, changes, reports, encounters, observations, results, appointments, reviews]) {
    if (r.error) throw new RecordsError('read')
  }

  const startKey = localDateKey(period.start)
  const endKey = localDateKey(period.end)
  const inPeriod = (day: string | null | undefined) => !!day && day >= startKey && day <= endKey

  // Only the chosen period: a previous result outside it stays out of this file.
  const reportRows = ((reports.data as (LabReportRow & { file_path: string | null })[]) ?? [])
  const reportDates = new Map(reportRows.map((r) => [r.id, r.report_date]))
  const labResults = ((results.data as LabResult[]) ?? [])
    .filter((r) => inPeriod(printedDay(r, reportDates.get(r.report_id)) || r.created_at.slice(0, 10)))
  const usedReports = new Set(labResults.map((r) => r.report_id))
  const labReports = reportRows.filter((r) => usedReports.has(r.id) || inPeriod(r.report_date ?? r.created_at.slice(0, 10)))

  const encounterRows = ((encounters.data as Encounter[]) ?? []).filter((e) =>
    e.kind === 'emergency' ? (!!e.visit_at && new Date(e.visit_at) >= period.from && new Date(e.visit_at) < period.to)
      : inPeriod(e.admitted_on) || inPeriod(e.discharged_on))

  let attachments: ReportSource['attachments'] = null
  if (includeAttachments) {
    const images: { label: string; dataUri: string }[] = []
    const documents: { label: string; pages?: number }[] = []
    const pdfs: Uint8Array[] = []
    let pagesAdded = 0
    const items: { path: string; mime: string; label: string }[] = []
    for (const r of labReports) {
      const fp = (r as any).file_path as string | null
      if (fp && r.mime_type) items.push({ path: fp, mime: r.mime_type, label: `Lab report ${r.id.slice(0, 8).toUpperCase()}${r.lab_name ? ` · ${r.lab_name}` : ''}${r.file_name ? ` · ${r.file_name}` : ''}` })
    }
    const seen = new Set<string>()
    for (const e of encounterRows) {
      if (!e.attachment_path || seen.has(e.attachment_path)) continue
      seen.add(e.attachment_path)
      const mime = /\.pdf$/i.test(e.attachment_path) ? 'application/pdf' : /\.png$/i.test(e.attachment_path) ? 'image/png' : 'image/jpeg'
      items.push({ path: e.attachment_path, mime, label: `${e.kind === 'emergency' ? 'Emergency visit' : 'Hospital admission'}${e.attachment_name ? ` · ${e.attachment_name}` : ''}` })
    }
    for (const it of items) {
      if (isImage(it.mime)) {
        const uri = await storedImageDataUri(it.path, it.mime)
        if (uri) images.push({ label: it.label, dataUri: uri })
        else documents.push({ label: `${it.label} (image could not be included)` })
      } else {
        // A PDF's own pages go after the printed report (phones only: the web prints from the browser).
        const bytes = it.mime === 'application/pdf' && Platform.OS !== 'web' ? await storedBytes(it.path) : null
        const pages = bytes ? await pdfPageCount(bytes) : null
        if (bytes && pages && pagesAdded + pages <= MAX_ATTACHED_PAGES) {
          pdfs.push(bytes)
          pagesAdded += pages
          documents.push({ label: it.label, pages })
        } else {
          documents.push({ label: it.label })
        }
      }
    }
    attachments = { images, documents, pdfs }
  }

  const who = profile.data as { name?: string | null; phone?: string | null } | null
  return {
    patientName: (who?.name ?? '').trim(),
    dateOfBirth: patient.date_of_birth,
    gender: patient.gender,
    phone: who?.phone ?? null,
    conditions: [...(patient.chronic_illnesses ?? []), ...(patient.other_conditions ?? [])],
    timeZone: patient.timezone,
    period,
    generatedAt: new Date(),
    bracelet,
    medications: (meds.data as Medication[]) ?? [],
    medicationLogs: logs,
    medicationChanges: (changes.data as MedicationChange[]) ?? [],
    labReports,
    labResults,
    encounters: encounterRows,
    observations: (observations.data as HealthObservation[]) ?? [],
    appointments: (appointments.data as Reminder[]) ?? [],
    reviews: (reviews.data as ReviewRow[]) ?? [],
    glucose: await glucoseSummary(patient, period),
    logoDataUri: await logoDataUri(),
    attachments,
  }
}

/**
 * Blood Glucose Summary (spec 5, section 3): diabetes and eligible CGM data only, the
 * 2.6 metrics over the report period (no 14 day cycle), counted in SQL. Off with the
 * rest of the CGM metrics until sensor validation (CGM_METRICS_ENABLED, BUILD_PLAN 17).
 */
async function glucoseSummary(patient: Patient, period: Period): Promise<GlucoseSummary | null> {
  if (!CGM_METRICS_ENABLED || !hasDiabetes(patient.chronic_illnesses ?? [], patient.other_conditions ?? [])) return null
  const { data, error } = await supabase.rpc('cgm_slot_counts', {
    p_patient: patient.id, p_from: period.from.toISOString(), p_to: period.to.toISOString(),
    p_slot_minutes: CGM_SLOT_MINUTES, p_low: CGM_RANGE.low, p_high: CGM_RANGE.high,
  })
  if (error) throw new RecordsError('read')
  const r = (Array.isArray(data) ? data[0] : data) as Record<string, number | string> | undefined
  const n = (k: string) => Number(r?.[k] ?? 0)
  const m = cgmMetrics({ expected: n('expected'), valid: n('valid'), below: n('below'), inRange: n('in_range'), above: n('above'), sumMgdl: n('sum_mgdl') })
  return m.validSlots > 0 ? m : null
}

/** Build, print and share. Resolves when the share sheet (or print dialog) closes. */
export async function exportPhysicianReport(patient: Patient, period: Period, includeAttachments: boolean): Promise<void> {
  const src = await loadReportSource(patient, period, includeAttachments)
  const report = computeReport(src)
  const pdfs = src.attachments?.pdfs ?? []
  // If the pages can't be added on this phone, the report says the PDFs stay in the app instead.
  const withoutPages = () => buildReportHtml({
    ...src,
    attachments: src.attachments && { ...src.attachments, documents: src.attachments.documents.map(({ label }) => ({ label })), pdfs: [] },
  }, report)
  await printAndShare(buildReportHtml(src, report), 'Prevelet health report', pdfs, withoutPages)
}

/** A stored original's bytes, through a file in the cache (never a base64 copy in memory), or null. */
async function storedBytes(path: string): Promise<Uint8Array | null> {
  const url = await signedUrl(path, 600)
  if (!url) return null
  try {
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system')
    const target = new File(Paths.cache, 'prevelet-attachment.pdf')
    if (target.exists) target.delete()
    const file = await File.downloadFileAsync(url, target)
    const bytes = await file.bytes()
    file.delete()
    return bytes
  } catch (e) {
    console.warn('[report] attachment unavailable:', e)
    return null
  }
}

/**
 * The blood glucose export: only glucose_readings in the period, plus the name,
 * age and sex for the header. Works for the person and for a linked caregiver
 * (RLS decides what each can read).
 */
export async function loadGlucoseSource(patient: Patient, period: Period): Promise<GlucoseSource> {
  const [profile, readings] = await Promise.all([
    supabase.from('profiles').select('name').eq('id', patient.profile_id).maybeSingle(),
    all<GlucoseRow>((a, b) => supabase.from('glucose_readings')
      .select('value_mgdl, measured_at, context, reading_type, actor_name')
      .eq('patient_id', patient.id)
      .gte('measured_at', period.from.toISOString()).lt('measured_at', period.to.toISOString())
      .order('measured_at', { ascending: false }).range(a, b)),
  ])
  const who = profile.data as { name?: string | null } | null
  return {
    patientName: (who?.name ?? '').trim(),
    dateOfBirth: patient.date_of_birth,
    gender: patient.gender,
    period,
    generatedAt: new Date(),
    readings,
    logoDataUri: await logoDataUri(),
  }
}

export async function exportGlucoseReport(patient: Patient, period: Period): Promise<void> {
  const src = await loadGlucoseSource(patient, period)
  await printAndShare(buildGlucoseHtml(src), 'Prevelet blood glucose export')
}

/**
 * Print HTML to an A4 PDF, add the attached PDFs' pages after it, and hand it to the share
 * sheet (the print dialog on the web, where nothing is added).
 */
async function printAndShare(html: string, title: string, pdfs: Uint8Array[] = [], withoutPages?: () => string): Promise<void> {
  if (Platform.OS === 'web') {
    await printOnWeb(html, title)
    return
  }
  const Print = require('expo-print') as typeof import('expo-print')
  // Margins live inside the document's own page boxes (see physicianReport's
  // paginator), so the printable area is the whole A4 sheet.
  let { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 })
  if (pdfs.length > 0) {
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system')
    try {
      const printed = new File(uri)
      const merged = await appendPdfs(await printed.bytes(), pdfs)
      const out = new File(Paths.cache, 'Prevelet-health-report.pdf')
      if (out.exists) out.delete()
      out.create()
      out.write(merged)
      printed.delete()
      uri = out.uri
    } catch (e) {
      console.warn('[report] PDF attachments could not be added:', e)
      if (withoutPages) uri = (await Print.printToFileAsync({ html: withoutPages(), width: 595, height: 842 })).uri
    }
  }
  const Sharing = require('expo-sharing') as typeof import('expo-sharing')
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: title })
  } else {
    await Print.printAsync({ uri })
  }
}

/**
 * expo-print's web build ignores `html` and prints the current app page, so
 * on the web the report is printed from an off-screen frame laid out at A4
 * width (794 CSS px) — the browser's dialog then offers "Save as PDF".
 */
function printOnWeb(html: string, title: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.setAttribute('title', title)
    Object.assign(frame.style, { position: 'fixed', left: '-10000px', top: '0', width: '794px', height: '1123px', border: '0' })
    frame.onload = () => {
      const w = frame.contentWindow
      if (!w) { frame.remove(); reject(new Error('print frame unavailable')); return }
      // Let the paginator run, then print; the dialog blocks until it closes.
      setTimeout(() => {
        try { w.focus(); w.print(); resolve() } catch (e) { reject(e) } finally { setTimeout(() => frame.remove(), 1000) }
      }, 300)
    }
    frame.srcdoc = html
    document.body.appendChild(frame)
  })
}
