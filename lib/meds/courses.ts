/**
 * Medication courses (File 04 §03, §05) — pure helpers for the course
 * lifecycle: current vs past, lazy completion of a finished temporary course,
 * the frequency implied by a schedule, change rows for the history and stop
 * reasons. Nothing is ever deleted: a course leaves the active views by
 * status, and 'entered_in_error' is hidden everywhere but kept in the DB.
 */
import type { Medication, MedicationChange, MedicationDurationType, MedicationFrequency, MedicationInstructions } from '../../types/database'

const pad = (n: number) => String(n).padStart(2, '0')
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export type CourseBucket = 'current' | 'past' | 'hidden'

/** A temporary course still marked active although its end date has passed. */
export function isExpiredTemporary(med: Medication, now: Date = new Date()): boolean {
  return (med.status ?? 'active') === 'active' && med.duration_type === 'temporary'
    && !!med.end_date && med.end_date.slice(0, 10) < dayKey(now)
}

/** Where a course is listed: active views, Past Medications, or nowhere. */
export function courseBucket(med: Medication, now: Date = new Date()): CourseBucket {
  if (med.status === 'entered_in_error') return 'hidden'
  if (med.status === 'stopped' || med.status === 'completed') return 'past'
  if (isExpiredTemporary(med, now)) return 'past'
  return 'current'
}

export function isAsNeeded(durationType: MedicationDurationType | undefined, frequency?: MedicationFrequency | null): boolean {
  return durationType === 'as_needed' || frequency === 'as_needed'
}

/**
 * The stored frequency implied by a schedule. The schedule (times) is the
 * truth; frequency is kept consistent with it for the clinical engine.
 */
export function frequencyFor(durationType: MedicationDurationType, times: string[]): MedicationFrequency {
  if (durationType === 'as_needed') return 'as_needed'
  if (times.length <= 1) return 'once_daily'
  if (times.length === 2) return 'twice_daily'
  return 'three_times_daily'
}

/** Normalise "H:MM" / "HH:MM" → "HH:MM", sorted, unique; invalid entries dropped. */
export function normaliseTimes(times: string[]): string[] {
  const out = new Set<string>()
  for (const raw of times) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(raw.trim())
    if (!m) continue
    const h = Number(m[1]); const min = Number(m[2])
    if (h > 23 || min > 59) continue
    out.add(`${pad(h)}:${pad(min)}`)
  }
  return [...out].sort()
}

/** The last day of an N-day course that starts on `start` ('YYYY-MM-DD'). */
export function endDateFor(start: string, days: number): string {
  const [y, m, d] = start.split('-').map(Number)
  const end = new Date(y, (m || 1) - 1, d || 1)
  end.setDate(end.getDate() + Math.max(1, Math.round(days)) - 1)
  return dayKey(end)
}

/** Inclusive length in days of a course ('YYYY-MM-DD' bounds). */
export function courseLengthDays(start: string, end: string): number {
  const [y1, m1, d1] = start.split('-').map(Number)
  const [y2, m2, d2] = end.split('-').map(Number)
  const ms = new Date(y2, m2 - 1, d2).getTime() - new Date(y1, m1 - 1, d1).getTime()
  return Math.round(ms / 864e5) + 1
}

/** The fields a person edits; also the snapshot written to medication_changes. */
export interface MedicationDraft {
  name: string
  dosage: string
  times: string[]
  duration_type: MedicationDurationType
  start_date: string
  end_date: string | null
  instructions: MedicationInstructions
  is_critical: boolean
  /** How often the times apply: every N days / weeks / months from start_date. */
  repeat_every: number
  repeat_unit: 'day' | 'week' | 'month'
}

/** The "How often" choices offered in the form (founder, 23 Nov 2026). */
export const REPEAT_CHOICES = [
  { id: 'daily', every: 1, unit: 'day' },
  { id: 'weekly', every: 1, unit: 'week' },
  { id: 'biweekly', every: 2, unit: 'week' },
  { id: 'monthly', every: 1, unit: 'month' },
] as const
export type RepeatChoiceId = typeof REPEAT_CHOICES[number]['id']

/** The choice a saved interval matches ('daily' for anything unknown). */
export function repeatChoiceOf(every: number | null | undefined, unit: string | null | undefined): RepeatChoiceId {
  return REPEAT_CHOICES.find((c) => c.every === (every ?? 1) && c.unit === (unit ?? 'day'))?.id ?? 'daily'
}

export function draftFrom(med: Medication): MedicationDraft {
  const durationType: MedicationDurationType = med.duration_type ?? (med.frequency === 'as_needed' ? 'as_needed' : 'ongoing')
  return {
    name: med.name,
    dosage: med.dosage ?? '',
    times: durationType === 'as_needed' ? [] : normaliseTimes(med.times ?? []),
    duration_type: durationType,
    start_date: (med.start_date ?? med.created_at ?? dayKey(new Date())).slice(0, 10),
    end_date: med.end_date ? med.end_date.slice(0, 10) : null,
    instructions: (med.instructions ?? 'none') as MedicationInstructions,
    is_critical: !!med.is_critical,
    repeat_every: med.repeat_every ?? 1,
    repeat_unit: med.repeat_unit ?? 'day',
  }
}

/** The medications row for a draft (frequency derived, PRN has no times). */
export function rowFromDraft(d: MedicationDraft) {
  const asNeeded = d.duration_type === 'as_needed'
  const times = asNeeded ? [] : normaliseTimes(d.times)
  return {
    name: d.name.trim(),
    dosage: d.dosage.trim() || null,
    times,
    frequency: frequencyFor(d.duration_type, times),
    duration_type: d.duration_type,
    start_date: d.start_date,
    end_date: d.duration_type === 'temporary' ? d.end_date : null,
    instructions: d.instructions,
    is_critical: d.is_critical,
    repeat_every: asNeeded ? 1 : d.repeat_every ?? 1,
    repeat_unit: asNeeded ? 'day' : d.repeat_unit ?? 'day',
  }
}

export interface ChangeRow {
  change_type: MedicationChange['change_type']
  previous: Record<string, unknown>
  current: Record<string, unknown>
}

/**
 * The medication_changes rows an edit produces: a dose change and a schedule
 * change each get their own row (they are what the dose history shows);
 * anything else is one 'edited' row. Empty when nothing changed.
 */
export function medicationDiff(prev: MedicationDraft, next: MedicationDraft): ChangeRow[] {
  const a = rowFromDraft(prev)
  const b = rowFromDraft(next)
  const rows: ChangeRow[] = []
  if ((a.dosage ?? '') !== (b.dosage ?? '')) {
    rows.push({ change_type: 'dose_changed', previous: { dosage: a.dosage }, current: { dosage: b.dosage } })
  }
  if (a.times.join(',') !== b.times.join(',') || a.duration_type !== b.duration_type
    || a.repeat_every !== b.repeat_every || a.repeat_unit !== b.repeat_unit) {
    rows.push({
      change_type: 'schedule_changed',
      previous: { times: a.times, frequency: a.frequency, duration_type: a.duration_type, repeat_every: a.repeat_every, repeat_unit: a.repeat_unit },
      current: { times: b.times, frequency: b.frequency, duration_type: b.duration_type, repeat_every: b.repeat_every, repeat_unit: b.repeat_unit },
    })
  }
  const other: (keyof typeof a)[] = ['name', 'start_date', 'end_date', 'instructions', 'is_critical']
  const changed = other.filter((k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null))
  if (changed.length) {
    rows.push({
      change_type: 'edited',
      previous: Object.fromEntries(changed.map((k) => [k, a[k] ?? null])),
      current: Object.fromEntries(changed.map((k) => [k, b[k] ?? null])),
    })
  }
  return rows
}

// ─── Stopping a course ──────────────────────────────────────────────────────

export const STOP_REASONS = ['finished_course', 'doctor_stopped', 'side_effects', 'other'] as const
export type StopReasonCode = typeof STOP_REASONS[number]

/** Stored as a code (translated at display); "Other" keeps the person's note: "other: <note>". */
export function encodeStopReason(code: StopReasonCode, note?: string): string {
  const n = note?.trim()
  return code === 'other' && n ? `other: ${n}` : code
}

export function decodeStopReason(stored: string | null | undefined): { code: StopReasonCode | null; note: string | null } {
  if (!stored) return { code: null, note: null }
  if ((STOP_REASONS as readonly string[]).includes(stored)) return { code: stored as StopReasonCode, note: null }
  if (stored.startsWith('other:')) return { code: 'other', note: stored.slice(6).trim() || null }
  return { code: null, note: stored }
}

// ─── Dose history ───────────────────────────────────────────────────────────

export interface DoseHistoryEntry {
  at: string
  type: MedicationChange['change_type']
  dosage?: string | null
  times?: string[]
  reason?: string | null
  actorName?: string | null
}

/**
 * The course's dose and schedule history, oldest first: the strength and
 * times in force from each effective date, plus its stop / completion.
 */
export function doseHistory(changes: MedicationChange[]): DoseHistoryEntry[] {
  return [...changes]
    .sort((a, b) => new Date(a.effective_at).getTime() - new Date(b.effective_at).getTime())
    .filter((c) => c.change_type !== 'edited')
    .map((c) => {
      const cur = (c.current ?? {}) as Record<string, unknown>
      return {
        at: c.effective_at,
        type: c.change_type,
        dosage: 'dosage' in cur ? (cur.dosage as string | null) : undefined,
        times: Array.isArray(cur.times) ? (cur.times as string[]) : undefined,
        reason: c.reason,
        actorName: c.actor_name,
      }
    })
}
