/**
 * Reminders — reads and writes. The patient and every linked caregiver share
 * full access to `reminders` (RLS), so these work for both roles.
 *
 * Every write reports `{ ok: false }` instead of throwing, so screens can tell
 * the person kindly; the Supabase message is logged, never shown. After any
 * change, `refreshReminderNotifications` reschedules this device's pushes.
 */
import type { Reminder } from '../../types/database'
import { supabase } from '../supabase'
import { currentActor, recordActivity } from '../actor'
import { diffFields, REMINDER_FIELDS, type Change } from '../careChanges'
import { deviceTimeZone } from '../dates'
import { nextCycle } from './rules'
import { syncReminderNotifications } from './schedule'
import { clearSnooze } from './storage'

export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

const fail = (where: string, message: string): { ok: false; error: string } => {
  console.warn(`[reminders] ${where}:`, message)
  return { ok: false, error: message }
}

/** The fields a form fills; the rest (patient, author, time zone, status) are stamped here. */
export type ReminderDraft = Pick<
  Reminder,
  'kind' | 'title' | 'specialty' | 'location' | 'notes' | 'test_code' | 'interval_months' | 'repeat'
  | 'due_at' | 'booked' | 'appointment_at' | 'source'
>

export async function fetchReminders(patientId: string): Promise<Result<Reminder[]>> {
  const { data, error } = await supabase
    .from('reminders')
    .select('*')
    .eq('patient_id', patientId)
    .order('due_at', { ascending: true, nullsFirst: false })
    .limit(300)
  if (error) return fail('load', error.message)
  return { ok: true, data: (data as Reminder[]) ?? [] }
}

export async function fetchReminder(id: string): Promise<Result<Reminder | null>> {
  const { data, error } = await supabase.from('reminders').select('*').eq('id', id).maybeSingle()
  if (error) return fail('load one', error.message)
  return { ok: true, data: (data as Reminder | null) ?? null }
}

/** Reschedule this device's reminder pushes from the patient's current list. */
export async function refreshReminderNotifications(patientId: string): Promise<void> {
  const res = await fetchReminders(patientId)
  if (res.ok) await syncReminderNotifications(res.data)
}

/**
 * A notice for the caregivers' Regular tab, with what changed (founder,
 * 24 Nov 2026). The app writes reminder notices itself: a repeating
 * reminder's next cycle is an insert that is not a new reminder.
 */
function reminderActivity(r: Reminder, change: 'created' | 'edited' | 'removed', diff: Change[]) {
  // No notices for changes to personal reminders (V1 backend spec 4.5).
  if (r.kind === 'personal') return
  recordActivity(r.patient_id, 'reminder_updated', {
    reminder_id: r.id, reminder_kind: r.kind, title: r.title, change, diff,
  })
}

export async function createReminder(patientId: string, draft: ReminderDraft): Promise<Result<Reminder>> {
  const actor = currentActor()
  const { data, error } = await supabase
    .from('reminders')
    .insert({
      ...draft,
      patient_id: patientId,
      status: 'active',
      enabled: true,
      timezone: deviceTimeZone(),
      created_by: actor.id,
      author_name: actor.name,
    })
    .select('*')
    .single()
  if (error || !data) return fail('create', error?.message ?? 'no row returned')
  const row = data as Reminder
  reminderActivity(row, 'created', diffFields({}, row as unknown as Record<string, unknown>, ['appointment_at', 'due_at']))
  void refreshReminderNotifications(patientId)
  return { ok: true, data: row }
}

export async function updateReminder(
  r: Reminder,
  patch: Partial<ReminderDraft> & Partial<Pick<Reminder, 'enabled' | 'status' | 'completed_at' | 'attendance' | 'attendance_by' | 'attendance_at'>>,
  opts: { activity?: boolean } = {},
): Promise<Result<Reminder>> {
  const { data, error } = await supabase
    .from('reminders')
    .update({ ...patch, timezone: deviceTimeZone(), updated_at: new Date().toISOString() })
    .eq('id', r.id)
    .select('*')
    .single()
  if (error || !data) return fail('update', error?.message ?? 'no row returned')
  const row = data as Reminder
  const diff = diffFields(r as unknown as Record<string, unknown>, row as unknown as Record<string, unknown>, REMINDER_FIELDS)
  if (diff.length && opts.activity !== false) reminderActivity(row, 'edited', diff)
  if (patch.due_at !== undefined && patch.due_at !== r.due_at) await clearSnooze(r.id)
  void refreshReminderNotifications(r.patient_id)
  return { ok: true, data: row }
}

/**
 * "I've booked it" — the appointment date and time only. Booking prompts stop
 * for this cycle; the day-before reminder takes over.
 */
export async function bookReminder(r: Reminder, appointmentAt: Date): Promise<Result<Reminder>> {
  // A rescheduled appointment gets a fresh attendance question for its new date.
  const res = await updateReminder(r, {
    booked: true, appointment_at: appointmentAt.toISOString(),
    ...(r.attendance ? { attendance: null, attendance_by: null, attendance_at: null } : {}),
  }, { activity: false })
  if (res.ok) {
    await clearSnooze(r.id)
    // One caregiver update, "Booking Update" (V1 backend spec 4.4); it pushes only
    // to caregivers who chose phone notices (trigger care_activity_regular_push).
    recordActivity(r.patient_id, 'appointment_booked', { reminder_id: r.id, reminder_kind: r.kind, title: r.title })
  }
  return res
}

/**
 * "Did you attend?" (V1 push #9) — the patient or a caregiver answers, from
 * the push buttons or the appointment screen. The first answer is kept;
 * returns the answer on record.
 */
export async function recordAttendance(
  reminderId: string, answer: 'attended' | 'missed' | 'rescheduled',
): Promise<Result<'attended' | 'missed' | 'rescheduled' | null>> {
  const { data, error } = await supabase.rpc('record_attendance', { p_reminder_id: reminderId, p_answer: answer })
  if (error) return fail('attendance', error.message)
  return { ok: true, data: (data as 'attended' | 'missed' | 'rescheduled' | null) ?? null }
}

/**
 * Done. Closes this occurrence (it moves to History) and, for a lab or a
 * repeating reminder, opens the next one. The next row is written FIRST: if
 * closing then fails, it is removed again, so a failure never leaves two
 * live copies or ends a series.
 */
export async function completeReminder(r: Reminder, now: Date = new Date()): Promise<Result<{ done: Reminder; next: Reminder | null }>> {
  const nextRow = nextCycle(r, now)
  let next: Reminder | null = null
  if (nextRow) {
    const { data, error } = await supabase
      .from('reminders')
      .insert({ ...nextRow, timezone: deviceTimeZone() ?? nextRow.timezone })
      .select('*')
      .single()
    if (error || !data) return fail('next cycle', error?.message ?? 'no row returned')
    next = data as Reminder
  }
  const { data, error } = await supabase
    .from('reminders')
    .update({ status: 'done', completed_at: now.toISOString(), updated_at: now.toISOString() })
    .eq('id', r.id)
    .select('*')
    .single()
  if (error || !data) {
    if (next) await supabase.from('reminders').delete().eq('id', next.id)
    return fail('complete', error?.message ?? 'no row returned')
  }
  await clearSnooze(r.id)
  void refreshReminderNotifications(r.patient_id)
  return { ok: true, data: { done: data as Reminder, next } }
}

export async function deleteReminder(r: Reminder): Promise<Result<null>> {
  const { error } = await supabase.from('reminders').delete().eq('id', r.id)
  if (error) return fail('delete', error.message)
  reminderActivity(r, 'removed', [])
  await clearSnooze(r.id)
  void refreshReminderNotifications(r.patient_id)
  return { ok: true, data: null }
}

/** Notifications on/off for this reminder (it stays in the list either way). */
export function setReminderEnabled(r: Reminder, enabled: boolean): Promise<Result<Reminder>> {
  return updateReminder(r, { enabled })
}
