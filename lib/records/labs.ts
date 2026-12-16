/**
 * Lab Results data flow (File 04 §07): upload → duplicate check → store the
 * original → lab_reports row → `lab-extract` Edge Function → fixed template.
 *
 * Automatic reading may be unavailable (switched off — the current
 * production state). Then the report is marked 'unavailable' and shows its
 * original file only: results are never typed in (founder, 14 Dec 2026). What is
 * read is rendered by the template (lib/records/labTemplate.ts), whose English
 * overview, specialties and version are persisted on the report.
 */
import { supabase } from '../supabase'
import { currentActor } from '../actor'
import type { LabReport, LabResult, LabExtractionStatus } from '../../types/database'
import { prepare, uploadOriginal, discardUpload, RecordsError, type PickedFile } from './files'
import { isImportedLabReport } from './labTrend'
import type { UploadStep } from './uploadTrail'
import {
  buildLabTemplate, computeFlag, findPrevious, compareValues, renderOverview, ENGLISH, LAB_TEMPLATE_VERSION,
  type LabTemplate,
} from './labTemplate'

/**
 * An Arabic-only report, which is kept but never read: `lab-extract` leaves this
 * reason on it, and the report says so (founder, 16 Dec 2026).
 */
export const isArabicOnlyReport = (r: Pick<LabReport, 'extraction_status' | 'extraction_source'>): boolean =>
  r.extraction_status === 'unavailable' && r.extraction_source === 'arabic_only'

/** A report still 'pending' after this long is treated as not being read. */
export const EXTRACTION_STALE_MS = 3 * 60_000

export interface UploadResult { reportId: string; duplicate: boolean }

/** Save a new lab report (or find the identical one already saved). `onStep` is told before each step. */
export async function uploadLabReport(
  patientId: string, file: PickedFile, onStep: (step: UploadStep) => Promise<void> = async () => {},
): Promise<UploadResult> {
  await onStep('reading')
  const { bytes, hash } = await prepare(file)

  const existing = await supabase.from('lab_reports').select('id')
    .eq('patient_id', patientId).eq('file_hash', hash).limit(1).maybeSingle()
  if (existing.error) throw new RecordsError('save')
  if (existing.data) return { reportId: (existing.data as { id: string }).id, duplicate: true }

  await onStep('sending')
  const path = await uploadOriginal(patientId, 'labs', file, bytes)
  await onStep('saving')
  const actor = currentActor()
  const { data, error } = await supabase.from('lab_reports').insert({
    patient_id: patientId,
    file_path: path,
    file_name: file.name,
    mime_type: file.mimeType,
    file_hash: hash,
    extraction_status: 'pending',
    created_by: actor.id,
    author_name: actor.name,
  }).select('id').single()

  if (error || !data) {
    await discardUpload(path)
    // Saved a moment ago from another device (unique patient + hash)?
    if (error?.code === '23505') {
      const again = await supabase.from('lab_reports').select('id').eq('patient_id', patientId).eq('file_hash', hash).maybeSingle()
      if (again.data) return { reportId: (again.data as { id: string }).id, duplicate: true }
    }
    throw new RecordsError('save')
  }
  const reportId = (data as { id: string }).id
  return { reportId, duplicate: false }
}

/**
 * Ask the Edge Function to read the report. Any failure — switched off, the
 * function not deployed, a network error — leaves the report 'unavailable',
 * with its original file only; nothing is ever guessed.
 */
export async function runExtraction(reportId: string): Promise<LabExtractionStatus> {
  let status: LabExtractionStatus = 'unavailable'
  try {
    const { data, error } = await supabase.functions.invoke('lab-extract', { body: { report_id: reportId } })
    const s = !error && data && typeof data === 'object' ? (data as { status?: string }).status : null
    if (s === 'extracted' || s === 'partial' || s === 'unreadable' || s === 'manual') status = s
    if (error) console.warn('[labs] lab-extract failed:', error.message)
  } catch (e) {
    console.warn('[labs] lab-extract failed:', e)
  }
  if (status === 'unavailable') {
    const { error } = await supabase.from('lab_reports').update({ extraction_status: 'unavailable' })
      .eq('id', reportId).eq('extraction_status', 'pending')
    if (error) console.warn('[labs] could not mark report unavailable:', error.message)
  }
  return status
}

export interface LoadedReport {
  report: LabReport
  results: LabResult[]
  /** Every other result of this patient (for comparisons). */
  history: LabResult[]
  /** Reports read from an original file, this one included: only they can make a trend. */
  importedReportIds: Set<string>
}

export async function loadReport(reportId: string): Promise<LoadedReport | null> {
  const { data: report, error } = await supabase.from('lab_reports').select('*').eq('id', reportId).maybeSingle()
  if (error) throw new RecordsError('read')
  if (!report) return null
  const r = report as LabReport
  const [{ data: results, error: e1 }, { data: history, error: e2 }] = await Promise.all([
    supabase.from('lab_results').select('*').eq('report_id', reportId),
    supabase.from('lab_results').select('*, lab_reports(file_name, file_path, extraction_status)').eq('patient_id', r.patient_id).neq('report_id', reportId)
      .order('collected_on', { ascending: false }).limit(1000),
  ])
  if (e1 || e2) throw new RecordsError('read')
  type WithReport = LabResult & { lab_reports?: { file_name: string | null; file_path: string | null; extraction_status: string | null } | null }
  const rows = (history as WithReport[]) ?? []
  const importedReportIds = new Set(rows.filter((h) => h.lab_reports && isImportedLabReport(h.lab_reports)).map((h) => h.report_id))
  if (isImportedLabReport(r)) importedReportIds.add(r.id)
  return {
    report: r,
    results: (results as LabResult[]) ?? [],
    history: rows.map(({ lab_reports: _, ...h }) => h as LabResult),
    importedReportIds,
  }
}

export function templateFor(l: LoadedReport): LabTemplate {
  return buildLabTemplate({ status: l.report.extraction_status, results: l.results, history: l.history })
}

/**
 * Persist what the template decided: each result's flag + comparison, and
 * the report's English overview, specialties and template version. Display
 * never depends on this succeeding (the screen renders from the same pure
 * template), so a failure is logged rather than shown.
 */
export async function persistTemplate(l: LoadedReport): Promise<void> {
  const tpl = templateFor(l)
  const updates = l.results.map((r) => {
    const flag = computeFlag(r.value_num, r.ref_low, r.ref_high, r.readable)
    const prev = findPrevious(r, l.history)
    const comparison = prev && r.value_num != null && prev.value_num != null ? compareValues(r.value_num, prev.value_num) : null
    const prevId = prev?.id ?? null
    if (r.flag === flag && r.comparison === comparison && r.previous_result_id === prevId) return null
    return supabase.from('lab_results').update({ flag, comparison, previous_result_id: prevId }).eq('id', r.id)
  }).filter(Boolean)
  const overview = tpl.overview.length ? renderOverview(tpl, ENGLISH) : null
  const results = await Promise.all([
    ...updates,
    supabase.from('lab_reports').update({
      overview, consult_specialties: tpl.consult, template_version: LAB_TEMPLATE_VERSION,
    }).eq('id', l.report.id),
  ])
  for (const res of results) if (res && (res as any).error) console.warn('[labs] template not persisted:', (res as any).error.message)
}

/** Remove one value typed in before 14 Dec 2026. */
export async function removeResult(resultId: string): Promise<void> {
  const { error } = await supabase.from('lab_results').delete().eq('id', resultId)
  if (error) throw new RecordsError('save')
}
