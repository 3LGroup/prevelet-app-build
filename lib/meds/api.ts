/**
 * Medication reads and writes (File 04 §03–§05). Every Supabase `{ error }`
 * is checked. Writes keep the actor, timestamps and history:
 *  - dose events are idempotent (dose_key + client_request_id unique indexes)
 *    and never double-counted on a retry;
 *  - course edits write medication_changes (append-only);
 *  - log corrections write medication_log_corrections (append-only, reason
 *    required) before the log changes;
 *  - nothing is deleted: stop / complete / entered-in-error are statuses.
 */
import { V1_SCOPE } from '../v1Scope'
import * as Crypto from 'expo-crypto'
import { supabase } from '../supabase'
import { currentActor, recordActivity } from '../actor'
import { broadcastAlert } from '../realtime-alerts'
import { offlineSyncService } from '../../services/offlineSync'
import type {
  InteractionRule, Medication, MedicationChange, MedicationLog, MedicationQuestion, MedicationTip,
  MedicationWarning, RamadanModeState,
} from '../../types/database'
import { isCurrent } from './doses'
import { checkInteractions, desiredWarnings, drugClassFor, matchTips, planWarningSync } from './knowledge'
import {
  draftFrom, isExpiredTemporary, medicationDiff, normaliseTimes, rowFromDraft, type ChangeRow, type MedicationDraft,
} from './courses'

type PgError = { code?: string; message?: string; details?: string } | null

/** A failed fetch (offline, DNS, timeout) rather than a database answer. */
export function isNetworkError(error: PgError | unknown): boolean {
  const e = error as PgError
  if (!e) return false
  const msg = `${e.message ?? ''} ${e.details ?? ''}`
  return !e.code && /network|fetch|timed? ?out|offline|connection/i.test(msg)
}

function uuid(): string {
  try { return Crypto.randomUUID() } catch { return `${Date.now().toString(16)}-0000-4000-8000-${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}` }
}

// ─── Reads ──────────────────────────────────────────────────────────────────

export async function fetchMedications(patientId: string): Promise<Medication[]> {
  const { data, error } = await supabase.from('medications').select('*').eq('patient_id', patientId).order('name')
  if (error) throw error
  return (data ?? []) as Medication[]
}

/** Logs with scheduled_time in [from, to) — PRN logs use their taken time there. Paged past the 1000-row cap. */
export async function fetchLogs(patientId: string, from: Date, to?: Date): Promise<MedicationLog[]> {
  const out: MedicationLog[] = []
  const PAGE = 1000
  for (let page = 0; page < 20; page++) {
    let q = supabase.from('medication_logs').select('*').eq('patient_id', patientId).gte('scheduled_time', from.toISOString())
    if (to) q = q.lt('scheduled_time', to.toISOString())
    const { data, error } = await q.order('scheduled_time', { ascending: true }).range(page * PAGE, page * PAGE + PAGE - 1)
    if (error) throw error
    out.push(...((data ?? []) as MedicationLog[]))
    if (!data || data.length < PAGE) break
  }
  return out
}

/** The (non-additional) record of a scheduled dose, if any. */
export async function fetchLogByDoseKey(doseKey: string): Promise<MedicationLog | null> {
  const { data, error } = await supabase.from('medication_logs').select('*')
    .eq('dose_key', doseKey).eq('additional_dose', false).limit(1).maybeSingle()
  if (error) { console.warn('[meds] duplicate lookup failed:', error.message); return null }
  return (data as MedicationLog) ?? null
}

export async function fetchChanges(patientId: string, medicationId?: string): Promise<MedicationChange[]> {
  let q = supabase.from('medication_changes').select('*').eq('patient_id', patientId)
  if (medicationId) q = q.eq('medication_id', medicationId)
  const { data, error } = await q.order('effective_at', { ascending: true })
  if (error) throw error
  return (data ?? []) as MedicationChange[]
}

export async function fetchWarnings(patientId: string): Promise<MedicationWarning[]> {
  const { data, error } = await supabase.from('medication_warnings').select('*').eq('patient_id', patientId).order('created_at')
  if (error) throw error
  return (data ?? []) as MedicationWarning[]
}

/** Enabled pre-dose questions for a medication; [] if the feature isn't available. */
export async function fetchPreDoseQuestions(medicationId: string): Promise<MedicationQuestion[]> {
  const { data, error } = await supabase.from('medication_questions').select('*')
    .eq('medication_id', medicationId).eq('enabled', true).order('sort_order', { ascending: true })
  if (error) { console.warn('[meds] pre-dose questions unavailable:', error.message); return [] }
  return (data ?? []) as MedicationQuestion[]
}

let knowledge: { rules: InteractionRule[]; tips: MedicationTip[]; at: number } | null = null

/**
 * The interaction and tip registers (reference data), cached for the
 * session. `ok: false` when they couldn't be read — callers then show
 * nothing and change nothing (no register is never "safe").
 */
export async function fetchKnowledge(): Promise<{ ok: boolean; rules: InteractionRule[]; tips: MedicationTip[] }> {
  if (knowledge && Date.now() - knowledge.at < 6 * 3600_000) return { ok: true, rules: knowledge.rules, tips: knowledge.tips }
  const [r, t] = await Promise.all([
    supabase.from('interaction_rules').select('*').eq('active', true),
    supabase.from('medication_tips').select('*').eq('active', true),
  ])
  if (r.error || t.error) {
    console.warn('[meds] knowledge registers unavailable:', r.error?.message ?? t.error?.message)
    return { ok: false, rules: [], tips: [] }
  }
  knowledge = { rules: (r.data ?? []) as InteractionRule[], tips: (t.data ?? []) as MedicationTip[], at: Date.now() }
  return { ok: true, rules: knowledge.rules, tips: knowledge.tips }
}

// ─── Knowledge warnings ─────────────────────────────────────────────────────

/**
 * Recompute interaction warnings and tips for the ACTIVE list and persist the
 * difference: new pairs are inserted (unique per patient + signature, so a
 * race between two devices is harmless), pairs whose medications are no
 * longer both active get resolved_at. "Got it" (acknowledged_at) is never
 * touched here. Returns the stored rows afterwards.
 */
export async function syncWarnings(patientId: string, meds: Medication[], now: Date = new Date()): Promise<MedicationWarning[]> {
  // Not in V1 (lib/v1Scope.ts): no interaction analysis, so nothing new is computed.
  if (!V1_SCOPE.medicationInteractions) return fetchWarnings(patientId)
  const [{ ok, rules, tips }, existing] = await Promise.all([fetchKnowledge(), fetchWarnings(patientId)])
  if (!ok) return existing
  const active = meds.filter((m) => isCurrent(m, now))
  const plan = planWarningSync(existing, desiredWarnings(checkInteractions(active, rules), matchTips(active, tips)))
  let changed = false
  if (plan.insert.length) {
    const { error } = await supabase.from('medication_warnings').upsert(
      plan.insert.map((d) => ({ patient_id: patientId, ...d })),
      { onConflict: 'patient_id,signature', ignoreDuplicates: true },
    )
    if (error) console.warn('[meds] warnings not saved:', error.message)
    else changed = true
  }
  if (plan.resolve.length) {
    const { error } = await supabase.from('medication_warnings').update({ resolved_at: now.toISOString() })
      .in('id', plan.resolve).is('resolved_at', null)
    if (error) console.warn('[meds] warnings not resolved:', error.message)
    else changed = true
  }
  if (plan.reopen.length) {
    const { error } = await supabase.from('medication_warnings').update({ resolved_at: null }).in('id', plan.reopen)
    if (error) console.warn('[meds] warnings not reopened:', error.message)
    else changed = true
  }
  return changed ? fetchWarnings(patientId) : existing
}

/** "Got it" / dismiss: hides the banner, keeps the record, never resolves it. */
export async function acknowledgeWarnings(ids: string[]): Promise<boolean> {
  if (!ids.length) return true
  const actor = currentActor()
  const { error } = await supabase.from('medication_warnings')
    .update({ acknowledged_at: new Date().toISOString(), acknowledged_by: actor.id })
    .in('id', ids).is('acknowledged_at', null)
  if (error) { console.warn('[meds] acknowledgement not saved:', error.message); return false }
  return true
}

// ─── Dose events ────────────────────────────────────────────────────────────

export interface DoseWrite {
  patientId: string
  medication: Medication
  /** The planned time; for an as-needed dose, the time it was taken. */
  scheduled: Date
  /** null for PRN. */
  doseKey: string | null
  status: 'taken' | 'skipped'
  /** Actual intake time (may be earlier than now); null for skipped. */
  takenAt: Date | null
  isPrn?: boolean
  /** A deliberate extra dose after the duplicate question. */
  additional?: boolean
}

export type DoseWriteResult =
  | { kind: 'saved'; log: MedicationLog }
  | { kind: 'queued'; log: MedicationLog }
  | { kind: 'duplicate'; existing: MedicationLog | null }
  | { kind: 'error'; message: string }

async function queueOffline(row: Record<string, unknown>): Promise<boolean> {
  try {
    await offlineSyncService.queueAction('medication_log', row)
    return true
  } catch (e) {
    console.warn('[meds] could not queue offline:', e)
    return false
  }
}

/**
 * Write ONE medication_logs row. Confirmation time is now; intake time may
 * be earlier. A patient's own report is 'self_reported', a caregiver's is
 * 'caregiver_confirmed' (never "administered"). A unique-violation on the
 * dose returns the existing record so the caller can ask about an
 * additional dose instead of counting it twice. Offline, the full row
 * (dose_key + client_request_id included) is queued so the replay is
 * idempotent.
 */
export async function recordDose(w: DoseWrite): Promise<DoseWriteResult> {
  const actor = currentActor()
  const now = new Date().toISOString()
  const row = {
    medication_id: w.medication.id,
    patient_id: w.patientId,
    scheduled_time: w.scheduled.toISOString(),
    status: w.status,
    taken_at: w.status === 'taken' ? (w.takenAt ?? new Date()).toISOString() : null,
    confirmed_at: now,
    dose_key: w.doseKey,
    actor_id: actor.id,
    actor_name: actor.name,
    actor_role: actor.role,
    intake_observation: w.status === 'taken' ? (actor.role === 'caregiver' ? 'caregiver_confirmed' : 'self_reported') : null,
    is_prn: !!w.isPrn,
    additional_dose: !!w.additional,
    client_request_id: uuid(),
  } as const
  const local: MedicationLog = { id: `local:${row.client_request_id}`, created_at: now, ...row }

  if (!offlineSyncService.getIsOnline()) {
    return (await queueOffline(row)) ? { kind: 'queued', log: local } : { kind: 'error', message: 'offline' }
  }
  const { data, error } = await supabase.from('medication_logs').insert(row).select('*').single()
  if (!error && data) return { kind: 'saved', log: data as MedicationLog }
  if (error?.code === '23505') {
    if (/request/i.test(error.message ?? '')) {
      // Our own earlier attempt already landed — the same request, not a second dose.
      const { data: same, error: e2 } = await supabase.from('medication_logs').select('*').eq('client_request_id', row.client_request_id).maybeSingle()
      if (!e2 && same) return { kind: 'saved', log: same as MedicationLog }
    }
    return { kind: 'duplicate', existing: w.doseKey ? await fetchLogByDoseKey(w.doseKey) : null }
  }
  if (isNetworkError(error)) {
    return (await queueOffline(row)) ? { kind: 'queued', log: local } : { kind: 'error', message: error?.message ?? 'offline' }
  }
  return { kind: 'error', message: error?.message ?? 'unknown' }
}

/**
 * A skipped critical medication raises the high-severity caregiver alert
 * (the behaviour CompactMedications had). The saved reason stays English —
 * saved text is never translated.
 */
export async function raiseCriticalSkipAlert(patientId: string, med: Medication): Promise<void> {
  const reason = `Critical medication skipped: ${med.name}`
  const { error } = await supabase.from('alerts').insert({ patient_id: patientId, severity: 'high', reason, state: 'open' })
  if (error) { console.warn('[meds] critical-skip alert not raised:', error.message); return }
  await broadcastAlert({ patient_id: patientId, severity: 'high', reason })
}

/**
 * Correct a saved dose. Entries are locked against casual toggling: a
 * correction needs a reason and writes an append-only audit row FIRST, then
 * changes the log and marks it corrected.
 */
export async function correctLog(log: MedicationLog, next: { status: 'taken' | 'skipped'; takenAt: Date | null }, reason: string): Promise<{ ok: true; log: MedicationLog } | { ok: false; message: string }> {
  const why = reason.trim()
  if (!why) return { ok: false, message: 'reason required' }
  const actor = currentActor()
  const current = { status: next.status, taken_at: next.status === 'taken' ? (next.takenAt ?? new Date()).toISOString() : null }
  const { error: auditError } = await supabase.from('medication_log_corrections').insert({
    log_id: log.id,
    patient_id: log.patient_id,
    previous: { status: log.status, taken_at: log.taken_at },
    current,
    reason: why,
    actor_id: actor.id,
    actor_name: actor.name,
  })
  if (auditError) return { ok: false, message: auditError.message }
  const patch: Record<string, unknown> = { ...current, corrected: true }
  if (current.status === 'taken' && !log.intake_observation) {
    patch.intake_observation = actor.role === 'caregiver' ? 'caregiver_confirmed' : 'self_reported'
  }
  const { data, error } = await supabase.from('medication_logs').update(patch).eq('id', log.id).select('*').single()
  if (error || !data) return { ok: false, message: error?.message ?? 'not updated' }
  return { ok: true, log: data as MedicationLog }
}

// ─── Courses ────────────────────────────────────────────────────────────────

async function writeChanges(med: Pick<Medication, 'id' | 'patient_id'>, rows: (ChangeRow & { reason?: string | null; effective_at?: string })[]): Promise<void> {
  if (!rows.length) return
  const actor = currentActor()
  const { error } = await supabase.from('medication_changes').insert(rows.map((r) => ({
    medication_id: med.id,
    patient_id: med.patient_id,
    change_type: r.change_type,
    previous: r.previous,
    current: r.current,
    reason: r.reason ?? null,
    effective_at: r.effective_at ?? new Date().toISOString(),
    actor_id: actor.id,
    actor_name: actor.name,
  })))
  if (error) console.warn('[meds] change history not saved:', error.message)
}

/** Add a confirmed medication (after "Confirm & save" — nothing is saved before). */
export async function createMedication(patientId: string, draft: MedicationDraft, source: 'manual' | 'search' | 'scan'): Promise<Medication> {
  const actor = currentActor()
  const row = {
    ...rowFromDraft(draft),
    patient_id: patientId,
    created_by: actor.id,
    status: 'active',
    source: actor.role === 'caregiver' ? 'caregiver' : source,
    drug_class: drugClassFor(draft.name),
    notes: null,
  }
  const { data, error } = await supabase.from('medications').insert(row).select('*').single()
  if (error || !data) throw error ?? new Error('not saved')
  const med = data as Medication
  await writeChanges(med, [{ change_type: 'created', previous: {}, current: rowFromDraft(draft) }])
  recordActivity(patientId, 'medication_schedule_updated', { medication_id: med.id, change: 'created', name: med.name })
  return med
}

/** Edit a course. A dose or schedule change is its own history row, effective now. */
export async function updateMedication(med: Medication, next: MedicationDraft): Promise<{ med: Medication; changed: boolean }> {
  const rows = medicationDiff(draftFrom(med), next)
  if (!rows.length) return { med, changed: false }
  const patch: Record<string, unknown> = { ...rowFromDraft(next), updated_at: new Date().toISOString() }
  if (next.name.trim() !== med.name) patch.drug_class = drugClassFor(next.name) ?? med.drug_class ?? null
  const { data, error } = await supabase.from('medications').update(patch).eq('id', med.id).select('*').single()
  if (error || !data) throw error ?? new Error('not saved')
  await writeChanges(med, rows)
  recordActivity(med.patient_id, 'medication_schedule_updated', {
    medication_id: med.id, change: rows.map((r) => r.change_type).join(','), name: (data as Medication).name,
  })
  return { med: data as Medication, changed: true }
}

/** Early stop: reason captured, reminders stop (status), history kept. */
export async function stopMedication(med: Medication, reason: string): Promise<Medication> {
  const actor = currentActor()
  const stoppedAt = new Date().toISOString()
  const { data, error } = await supabase.from('medications')
    .update({ status: 'stopped', stopped_at: stoppedAt, stop_reason: reason, stopped_by: actor.id, updated_at: stoppedAt })
    .eq('id', med.id).select('*').single()
  if (error || !data) throw error ?? new Error('not saved')
  await writeChanges(med, [{ change_type: 'stopped', previous: { status: med.status ?? 'active' }, current: { status: 'stopped', stopped_at: stoppedAt }, reason }])
  recordActivity(med.patient_id, 'medication_schedule_updated', { medication_id: med.id, change: 'stopped', name: med.name })
  return data as Medication
}

/** "Entered by mistake": hidden everywhere, kept in the database. */
export async function markEnteredInError(med: Medication): Promise<void> {
  const now = new Date().toISOString()
  const { error } = await supabase.from('medications').update({ status: 'entered_in_error', updated_at: now }).eq('id', med.id)
  if (error) throw error
  await writeChanges(med, [{ change_type: 'entered_in_error', previous: { status: med.status ?? 'active' }, current: { status: 'entered_in_error' } }])
  recordActivity(med.patient_id, 'medication_schedule_updated', { medication_id: med.id, change: 'entered_in_error', name: med.name })
}

/**
 * Temporary courses past their end date are shown as completed; set the
 * status lazily. The conditional update (status still 'active') means only
 * one device writes the history row. Returns true if anything changed.
 */
export async function completeExpiredCourses(meds: Medication[], now: Date = new Date()): Promise<boolean> {
  let changed = false
  for (const med of meds.filter((m) => isExpiredTemporary(m, now))) {
    const { data, error } = await supabase.from('medications')
      .update({ status: 'completed', updated_at: now.toISOString() })
      .eq('id', med.id).eq('status', 'active').select('id')
    if (error) { console.warn('[meds] course not completed:', error.message); continue }
    if (!data?.length) continue
    changed = true
    const [y, m, d] = (med.end_date ?? '').slice(0, 10).split('-').map(Number)
    const end = new Date(y, (m || 1) - 1, d || 1, 23, 59, 59)
    await writeChanges(med, [{ change_type: 'completed', previous: { status: 'active' }, current: { status: 'completed', end_date: med.end_date }, effective_at: end.toISOString() }])
  }
  return changed
}

/**
 * Ramadan Mode "Apply these times": only the times move — the dose and the
 * number of doses a day never change.
 */
export async function applyRamadanTimes(med: Medication, times: string[], reason: 'ramadan_mode' | 'ramadan_restore' = 'ramadan_mode'): Promise<Medication> {
  const next = normaliseTimes(times)
  if (next.length !== (med.times?.length ?? 0)) throw new Error('dose count must not change')
  const { data, error } = await supabase.from('medications').update({ times: next, updated_at: new Date().toISOString() })
    .eq('id', med.id).select('*').single()
  if (error || !data) throw error ?? new Error('not saved')
  await writeChanges(med, [{
    change_type: 'schedule_changed',
    previous: { times: normaliseTimes(med.times ?? []) },
    current: { times: next },
    reason,
  }])
  recordActivity(med.patient_id, 'medication_schedule_updated', {
    medication_id: med.id, change: reason === 'ramadan_mode' ? 'ramadan_times' : 'usual_times', name: med.name,
  })
  return data as Medication
}

export async function fetchRamadanState(patientId: string): Promise<RamadanModeState | null> {
  const { data, error } = await supabase.from('patients').select('ramadan_mode').eq('id', patientId).maybeSingle()
  if (error) { console.warn('[meds] ramadan state unavailable:', error.message); return null }
  return ((data as { ramadan_mode?: RamadanModeState | null } | null)?.ramadan_mode) ?? null
}

export async function saveRamadanState(patientId: string, state: RamadanModeState): Promise<boolean> {
  const { error } = await supabase.from('patients').update({ ramadan_mode: state }).eq('id', patientId)
  if (error) { console.warn('[meds] ramadan state not saved:', error.message); return false }
  return true
}
