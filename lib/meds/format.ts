/**
 * Text for medication screens — pure, with the translator and date
 * formatters injected so the wording can be unit-tested without the app
 * runtime. Screens call these with `medFmt` (lib/meds/fmt.ts).
 *
 * Medication names are never translated (they stay English in Arabic).
 */
import type { Medication, MedicationInstructions, MedicationLog } from '../../types/database'
import type { AdherenceSummary, DoseState, HistoryState, ScheduledDose } from './doses'
import { isPrn } from './doses'
import { decodeStopReason, repeatChoiceOf } from './courses'

export interface MedFmt {
  t: (key: string, params?: Record<string, string | number>) => string
  /** 12-hour time of an instant ("6:00 AM"). */
  time: (d: Date) => string
  /** 12-hour time of a stored "HH:MM". */
  clock: (hhmm: string) => string
  /** Short date ("20 Oct"). */
  date: (d: Date) => string
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** "Next medication at 2:00 PM" / "Next medication tomorrow at 6:00 AM" / "Nothing scheduled for today." */
export function nextDoseLine(next: ScheduledDose | null, now: Date, f: MedFmt): string {
  if (!next) return f.t('med.nothingToday')
  const time = f.time(next.scheduled)
  return sameDay(next.scheduled, now) ? f.t('med.nextAt', { time }) : f.t('med.nextTomorrowAt', { time })
}

const DOSE_STATE_KEY: Partial<Record<DoseState, string>> = {
  upcoming: 'med.stateUpcoming',
  due: 'med.stateDue',
  pending: 'med.statePending',
}

/** "6:00 AM · Upcoming" / "6:00 AM · Due now" / "6:00 AM · Awaiting confirmation". */
export function doseStatusLine(dose: ScheduledDose, state: DoseState, f: MedFmt): string {
  const key = DOSE_STATE_KEY[state]
  const time = f.time(dose.scheduled)
  return key ? `${time} · ${f.t(key)}` : time
}

export const HISTORY_STATE_KEY: Record<HistoryState, string> = {
  on_time: 'med.histOnTime',
  late: 'med.histLate',
  skipped: 'med.histSkipped',
  unconfirmed: 'med.histUnconfirmed',
  missed: 'med.histMissed',
  scheduled: 'med.histScheduled',
}

/** The state label of a history row; PRN and additional doses read as such. */
export function historyStateLabel(kind: 'scheduled' | 'prn' | 'additional', state: HistoryState, f: MedFmt): string {
  if (kind === 'prn') return f.t('med.histPrn')
  if (kind === 'additional') return f.t('med.histAdditional')
  return f.t(HISTORY_STATE_KEY[state])
}

/** "Scheduled 6:00 AM · Taken 6:40 AM" (actual time only when there is one). */
export function historyTimes(scheduled: Date | null, actual: Date | null, state: HistoryState, f: MedFmt): string {
  const parts: string[] = []
  if (scheduled) parts.push(f.t('med.scheduledAt', { time: f.time(scheduled) }))
  if (actual && state !== 'skipped') parts.push(f.t('med.takenAt', { time: f.time(actual) }))
  return parts.join(' · ')
}

/**
 * "by Sara" when someone other than the patient recorded it ("by you" for
 * the caregiver reading their own entry). The patient's own entries show no
 * actor.
 */
export function actorLine(log: Pick<MedicationLog, 'actor_role' | 'actor_id' | 'actor_name'> | undefined, viewerId: string | null, f: MedFmt): string | null {
  if (!log || log.actor_role !== 'caregiver') return null
  if (viewerId && log.actor_id === viewerId) return f.t('med.byYou')
  return log.actor_name ? f.t('med.byName', { name: log.actor_name }) : f.t('med.byCaregiver')
}

/** "6:00 AM, 6:00 PM", "8:00 AM · Every 2 weeks" or "As needed". */
export function scheduleLabel(med: Pick<Medication, 'times' | 'duration_type' | 'frequency' | 'repeat_every' | 'repeat_unit'>, f: MedFmt): string {
  if (isPrn(med)) return f.t('med.asNeeded')
  const times = [...(med.times ?? [])].sort()
  const at = times.length ? times.map(f.clock).join(', ') : f.t('med.noTimes')
  const every = repeatChoiceOf(med.repeat_every, med.repeat_unit)
  return every === 'daily' ? at : `${at} · ${f.t(`med.repeat_${every}`)}`
}

const parseDay = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1) }

/** "Ongoing" / "Until 20 Oct" / "As needed". */
export function durationLabel(med: Pick<Medication, 'duration_type' | 'end_date' | 'frequency'>, f: MedFmt): string {
  if (isPrn(med)) return f.t('med.asNeeded')
  if (med.duration_type === 'temporary' && med.end_date) return f.t('med.untilDate', { date: f.date(parseDay(med.end_date)) })
  if (med.duration_type === 'temporary') return f.t('med.durationTemporary')
  return f.t('med.durationOngoing')
}

export const INSTRUCTION_KEY: Record<Exclude<MedicationInstructions, 'none'>, string> = {
  with_food: 'med.instrWithFood',
  before_food: 'med.instrBeforeFood',
  after_food: 'med.instrAfterFood',
  empty_stomach: 'med.instrEmptyStomach',
}

/** "Take with food." etc.; null for none. */
export function instructionLabel(instr: MedicationInstructions | null | undefined, f: MedFmt): string | null {
  if (!instr || instr === 'none') return null
  return f.t(INSTRUCTION_KEY[instr])
}

const STOP_KEY: Record<string, string> = {
  finished_course: 'med.stopFinished',
  doctor_stopped: 'med.stopDoctor',
  side_effects: 'med.stopSideEffects',
  other: 'med.stopOther',
}

/** A stored stop reason, translated ("Doctor stopped it"; "Other: <note>"). */
export function stopReasonLabel(stored: string | null | undefined, f: MedFmt): string | null {
  const { code, note } = decodeStopReason(stored)
  if (!code) return note
  if (code === 'other' && note) return `${f.t('med.stopOther')}: ${note}`
  return f.t(STOP_KEY[code])
}

/** "1 Sep – 20 Oct" (or "From 1 Sep"). */
export function courseDates(med: Pick<Medication, 'start_date' | 'end_date' | 'stopped_at' | 'created_at'>, f: MedFmt): string {
  const start = med.start_date ? parseDay(med.start_date) : new Date(med.created_at)
  const endRaw = med.stopped_at ? new Date(med.stopped_at) : med.end_date ? parseDay(med.end_date) : null
  return endRaw ? `${f.date(start)} – ${f.date(endRaw)}` : f.t('med.fromDate', { date: f.date(start) })
}

/** 85 → "85%", 87.5 → "87.5%". */
export function pctText(p: number | null): string {
  return p == null ? '—' : `${Number.isInteger(p) ? p : p.toFixed(1)}%`
}

/**
 * The monthly adherence sentences, with explicit numerators and denominators:
 *   "34 on-time / 40 scheduled = 85%."
 *   "1 confirmed late, 3 explicitly skipped and 2 unconfirmed."
 *   "Overall confirmed taken = 35 / 40 = 87.5%."
 */
export function adherenceText(s: AdherenceSummary, f: MedFmt): { onTime: string; detail: string; overall: string } | null {
  if (s.scheduled === 0) return null
  return {
    onTime: f.t('med.adhOnTimeLine', { onTime: s.onTime, scheduled: s.scheduled, pct: pctText(s.onTimePct) }),
    detail: f.t('med.adhDetailLine', { late: s.late, skipped: s.skipped, unconfirmed: s.unconfirmed, missed: s.missed }),
    overall: f.t('med.adhOverallLine', { taken: s.taken, scheduled: s.scheduled, pct: pctText(s.takenPct) }),
  }
}

/** Medication + strength as shown on a dose row: "Levothyroxine 100 mcg". */
export function medTitle(med: Pick<Medication, 'name' | 'dosage'>): string {
  return med.dosage ? `${med.name} ${med.dosage}` : med.name
}
