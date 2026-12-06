/**
 * The Daily Check-in (File 04 §09 — overrides File 01's answer sets).
 * Pure functions: no React Native, no Supabase, so they unit-test under node.
 *
 * Exactly three fixed questions, one per actual local day, no backfill, no
 * visible archive. It is self-reflection, not a diagnostic exam: it raises no
 * alerts. The English below is what gets SAVED for the caregiver screens
 * (check_in_responses.question_text) — the UI shows t('ci.…') instead.
 */
import type { DailyCheckin } from '../../types/database'
import { localDateKey, addDays, startOfDay } from '../dates'
import { LOW_WELLBEING_PATTERN, NEXT_CHECK_IN_HOUR } from './config'

export type Feeling = NonNullable<DailyCheckin['feeling']>
export type Energy = NonNullable<DailyCheckin['energy']>
export type Unusual = NonNullable<DailyCheckin['unusual']>

/**
 * Who answered (File 02 §11). A caregiver either relays what the patient told
 * them, or reports only what they observed — never guessing how the person
 * feels, so an observed check-in has no feeling or energy answer.
 */
export type ResponseSource = 'self' | 'caregiver_told' | 'caregiver_observed'

export interface DailyAnswers {
  feeling: Feeling | null
  energy: Energy | null
  unusual: Unusual
  /** Only kept when unusual = 'yes_note'. */
  note?: string | null
}

export type DailyField = 'feeling' | 'energy' | 'unusual'

export interface DailyQuestion<V extends string = string> {
  /** Stable id — also check_in_responses.question_id. */
  id: 'daily_feeling' | 'daily_energy' | 'daily_unusual'
  field: DailyField
  /** Display order of the answers. */
  options: readonly V[]
  /** The answer that is a (low-severity) concern for the caregiver view. */
  concern: V
}

export const DAILY_QUESTIONS = [
  { id: 'daily_feeling', field: 'feeling', options: ['good', 'okay', 'not_great'], concern: 'not_great' },
  { id: 'daily_energy', field: 'energy', options: ['high', 'moderate', 'low'], concern: 'low' },
  // "Prefer to skip" exists on this question only.
  { id: 'daily_unusual', field: 'unusual', options: ['no', 'yes_note', 'skip'], concern: 'yes_note' },
] as const satisfies readonly DailyQuestion[]

/** English source text — saved, never translated (CLAUDE.md: translate at display). */
export const DAILY_EN = {
  questions: {
    feeling: 'How have you been feeling today?',
    energy: 'How was your energy today?',
    unusual: 'Have you noticed anything unusual about your health today?',
  },
  answers: {
    feeling: { good: 'Good', okay: 'Okay', not_great: 'Not great' },
    energy: { high: 'High', moderate: 'Moderate', low: 'Low' },
    unusual: { no: 'No, nothing unusual', yes_note: 'Yes, I would like to add a note', skip: 'Prefer to skip' },
  },
} as const

/** Whether one answer is a concern (not_great / low / yes_note). */
export function isDailyConcern(field: DailyField, value: string): boolean {
  const q = DAILY_QUESTIONS.find((x) => x.field === field)
  return !!q && q.concern === value
}

/** The note to save: trimmed, and only alongside "Yes, add a note". */
export function cleanNote(a: DailyAnswers): string | null {
  if (a.unusual !== 'yes_note') return null
  const n = (a.note ?? '').trim()
  return n.length ? n : null
}

export interface CompatResponse {
  question_id: string
  question_text: string
  /** check_in_responses.answer is boolean NOT NULL: true = a concern. */
  answer: boolean
  severity: 'low' | null
}

/**
 * The three legacy check_in_responses rows the caregiver screens read. A
 * concern is LOW severity — visible to the family, never an alarm.
 */
export function compatResponses(a: DailyAnswers): CompatResponse[] {
  // Unanswered (an observed check-in has no feeling / energy) → no legacy row.
  return DAILY_QUESTIONS.filter((q) => a[q.field] != null).map((q) => {
    const value = a[q.field] as string
    const label = (DAILY_EN.answers[q.field] as Record<string, string>)[value] ?? value
    const concern = isDailyConcern(q.field, value)
    return {
      question_id: q.id,
      question_text: `${DAILY_EN.questions[q.field]} ${label}`,
      answer: concern,
      severity: concern ? 'low' : null,
    }
  })
}

/**
 * patients.check_in_streak after today's check-in: +1 when the previous
 * check-in was yesterday or today (local days), else a fresh 1.
 */
export function nextStreak(lastCheckIn: string | null | undefined, streak: number | null | undefined, now: Date = new Date()): number {
  if (!lastCheckIn) return 1
  const last = new Date(lastCheckIn)
  if (Number.isNaN(last.getTime())) return 1
  const lastKey = localDateKey(last)
  const today = localDateKey(now)
  const yesterday = localDateKey(addDays(startOfDay(now), -1))
  return lastKey === today || lastKey === yesterday ? (streak || 0) + 1 : 1
}

/** patients.next_check_in: tomorrow at NEXT_CHECK_IN_HOUR local time. */
export function nextCheckInAt(now: Date = new Date()): Date {
  const d = addDays(startOfDay(now), 1)
  d.setHours(NEXT_CHECK_IN_HOUR, 0, 0, 0)
  return d
}

/**
 * What a caregiver's overview says about check-ins. next_check_in is saved only when a
 * check-in is completed, so once that time has passed it is no longer the next one:
 * show the last real check-in, never a date in the past labelled "next".
 */
export function checkInLine(
  next: string | null | undefined, last: string | null | undefined, now: Date = new Date(),
): { kind: 'next' | 'last'; at: string } | null {
  if (next && new Date(next).getTime() > now.getTime()) return { kind: 'next', at: next }
  return last ? { kind: 'last', at: last } : null
}

/** The first local day of the low-wellbeing window ('YYYY-MM-DD'). */
export function patternWindowStart(today: Date = new Date()): string {
  return localDateKey(addDays(startOfDay(today), -(LOW_WELLBEING_PATTERN.windowDays - 1)))
}

/**
 * Daily Check in Review (V1 backend spec 3.3): the distinct local days in the
 * last seven (today included) with a Not Great or Low Energy answer. Missing
 * days never count.
 */
export function lowWellbeingDays(
  rows: Pick<DailyCheckin, 'local_date' | 'feeling' | 'energy'>[],
  today: Date = new Date(),
): number {
  const from = patternWindowStart(today)
  const to = localDateKey(today)
  const lowDays = new Set<string>()
  for (const r of rows) {
    const day = (r.local_date || '').slice(0, 10)
    if (day < from || day > to) continue
    if (r.feeling === 'not_great' || r.energy === 'low') lowDays.add(day)
  }
  return lowDays.size
}

/** Whether the review shows: at least four of those days (spec 3.3). */
export function hasLowWellbeingPattern(
  rows: Pick<DailyCheckin, 'local_date' | 'feeling' | 'energy'>[],
  today: Date = new Date(),
): boolean {
  return lowWellbeingDays(rows, today) >= LOW_WELLBEING_PATTERN.minDays
}
