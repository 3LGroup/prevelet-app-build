/**
 * Lab Results data flow (File 04 §07): upload → duplicate check → store the
 * original → lab_reports row → `lab-extract` Edge Function → fixed template.
 *
 * Automatic reading may be unavailable (no AI key configured — the current
 * production state). Then the report is marked 'unavailable' and the person
 * adds the results by hand, test by test, with the laboratory's own range.
 * Either way the same template (lib/records/labTemplate.ts) renders them, and
 * its English overview, specialties and version are persisted on the report.
 */
import { supabase } from '../supabase'
import { currentActor, recordActivity } from '../actor'
import type { LabReport, LabResult, LabExtractionStatus } from '../../types/database'
import { prepare, uploadOriginal, discardUpload, RecordsError, type PickedFile } from './files'
import { analyteByCode } from './analytes'
import {
  buildLabTemplate, computeFlag, findPrevious, compareValues, renderOverview, ENGLISH, LAB_TEMPLATE_VERSION,
  type LabTemplate,
} from './labTemplate'

/** A report still 'pending' after this long is treated as not being read. */
export const EXTRACTION_STALE_MS = 3 * 60_000

export interface UploadResult { reportId: string; duplicate: boolean }

/** Save a new lab report (or find the identical one already saved). */
export async function uploadLabReport(patientId: string, file: PickedFile): Promise<UploadResult> {
  const { bytes, hash } = await prepare(file)

  const existing = await supabase.from('lab_reports').select('id')
    .eq('patient_id', patientId).eq('file_hash', hash).limit(1).maybeSingle()
  if (existing.error) throw new RecordsError('save')
  if (existing.data) return { reportId: (existing.data as { id: string }).id, duplicate: true }

  const path = await uploadOriginal(patientId, 'labs', bytes, file.mimeType, file.name)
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
  recordActivity(patientId, 'lab_uploaded', { report_id: reportId })
  return { reportId, duplicate: false }
}

/**
 * Ask the Edge Function to read the report. Any failure — no AI key, the
 * function not deployed, a network error — leaves the report 'unavailable' so
 * the person can add results by hand; nothing is ever guessed.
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
  /** Reports with an original file, this one included: only they can make a trend. */
  importedReportIds: Set<string>
}

export async function loadReport(reportId: string): Promise<LoadedReport | null> {
  const { data: report, error } = await supabase.from('lab_reports').select('*').eq('id', reportId).maybeSingle()
  if (error) throw new RecordsError('read')
  if (!report) return null
  const r = report as LabReport
  const [{ data: results, error: e1 }, { data: history, error: e2 }] = await Promise.all([
    supabase.from('lab_results').select('*').eq('report_id', reportId),
    supabase.from('lab_results').select('*, lab_reports(file_name, file_path)').eq('patient_id', r.patient_id).neq('report_id', reportId)
      .order('collected_on', { ascending: false }).limit(500),
  ])
  if (e1 || e2) throw new RecordsError('read')
  type WithReport = LabResult & { lab_reports?: { file_name: string | null; file_path: string | null } | null }
  const rows = (history as WithReport[]) ?? []
  const importedReportIds = new Set(rows.filter((h) => h.lab_reports?.file_name || h.lab_reports?.file_path).map((h) => h.report_id))
  if (r.file_name || r.file_path) importedReportIds.add(r.id)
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

export interface ManualResultInput {
  code: string
  /** The printed name, for a test outside the catalog. */
  name?: string
  value: number
  unit: string
  refLow: number | null
  refHigh: number | null
  /** 'YYYY-MM-DD' */
  collectedOn: string
}

/** Add (or replace) one result typed from the report. */
export async function saveManualResult(report: LabReport, input: ManualResultInput): Promise<void> {
  const a = analyteByCode(input.code)
  const { error } = await supabase.from('lab_results').upsert({
    report_id: report.id,
    patient_id: report.patient_id,
    analyte_code: input.code,
    analyte_name: a?.en ?? (input.name?.trim() || 'Test'),
    value_num: input.value,
    value_text: null,
    unit: input.unit.trim() || null,
    ref_low: input.refLow,
    ref_high: input.refHigh,
    ref_text: null,
    method: null,
    collected_on: input.collectedOn,
    readable: true,
    flag: computeFlag(input.value, input.refLow, input.refHigh),
  }, { onConflict: 'report_id,analyte_code' })
  if (error) throw new RecordsError('save')

  if (report.extraction_status === 'pending' || report.extraction_status === 'unavailable') {
    const { error: e2 } = await supabase.from('lab_reports').update({
      extraction_status: 'manual', extraction_source: 'manual',
      report_date: report.report_date ?? input.collectedOn,
    }).eq('id', report.id)
    if (e2) throw new RecordsError('save')
  }
}

export async function removeResult(resultId: string): Promise<void> {
  const { error } = await supabase.from('lab_results').delete().eq('id', resultId)
  if (error) throw new RecordsError('save')
}

export async function saveLabName(reportId: string, labName: string): Promise<void> {
  const { error } = await supabase.from('lab_reports').update({ lab_name: labName.trim() || null }).eq('id', reportId)
  if (error) throw new RecordsError('save')
}
