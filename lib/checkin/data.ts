/**
 * Check-in data access: one place that reads and writes daily_checkins and
 * monthly_reviews, plus the legacy check_ins / check_in_responses rows and the
 * patients columns the caregiver screens still read.
 *
 * Every write checks Supabase's `{ error }`. The PRIMARY record (the daily
 * check-in / monthly review) decides success: if it fails, the caller shows a
 * kind error and the person can retry. Compatibility writes after it are
 * logged, never surfaced — the person's answers are already safe and a
 * second attempt would hit the one-per-day / one-per-cycle constraint.
 */
import { supabase } from '../supabase'
import { localDateKey } from '../dates'
import { dayKeyIn, validZone } from '../meds/zone'
import { currentActor, recordActivity } from '../actor'
import type { DailyCheckin, MonthlyReview, Patient } from '../../types/database'
import { DAILY_QUESTION_SET_VERSION } from './config'
import { cleanNote, compatResponses, nextCheckInAt, nextStreak, patternWindowStart, type DailyAnswers, type ResponseSource } from './daily'
import { addMonthsKey, monthlyStatus, type MonthlyStatus } from './schedule'
import { MONTHLY_BANK_VERSION } from './monthlyBank'
import type { MonthlyOutcome, ScoredAnswer } from './scoring'
import { summarizeMonths, summaryWindowStart, type MonthlySummary, type SummaryRow } from './monthlySummary'

/** Postgres unique_violation — "already saved for this day / cycle". */
const UNIQUE_VIOLATION = '23505'

export type RecentDaily = Pick<DailyCheckin, 'local_date' | 'feeling' | 'energy'>
export type LastReview = Pick<MonthlyReview, 'cycle_due_on' | 'answers' | 'score' | 'outcome' | 'submitted_at'>

export interface CheckinOverview {
  todayDone: boolean
  /** Daily rows inside the low-wellbeing window (answers stay in-app, never listed). */
  recent: RecentDaily[]
  lastReview: LastReview | null
}

/** What the landing needs. Throws on a read error (the caller shows a retry). */
export async function loadCheckinOverview(patientId: string, now: Date = new Date()): Promise<CheckinOverview> {
  const today = localDateKey(now)
  const [daily, monthly] = await Promise.all([
    supabase
      .from('daily_checkins')
      .select('local_date, feeling, energy')
      .eq('patient_id', patientId)
      .gte('local_date', patternWindowStart(now))
      .order('local_date', { ascending: false }),
    fetchLastReview(patientId),
  ])
  if (daily.error) throw daily.error
  const recent = (daily.data ?? []) as RecentDaily[]
  return { todayDone: recent.some((r) => r.local_date === today), recent, lastReview: monthly }
}

/**
 * The Monthly Check-in Summary: this month's and last month's daily answers,
 * counted (lib/checkin/monthlySummary.ts). Notes are not read. Throws on a read error.
 */
export async function loadMonthlySummary(patientId: string, now: Date = new Date()): Promise<MonthlySummary> {
  const today = localDateKey(now)
  const { data, error } = await supabase
    .from('daily_checkins')
    .select('local_date, feeling, energy, unusual')
    .eq('patient_id', patientId)
    .gte('local_date', summaryWindowStart(today))
    .lte('local_date', today)
  if (error) throw error
  return summarizeMonths((data ?? []) as SummaryRow[], today)
}

/** The latest monthly review, or null. Throws on a read error. */
export async function fetchLastReview(patientId: string): Promise<LastReview | null> {
  const { data, error } = await supabase
    .from('monthly_reviews')
    .select('cycle_due_on, answers, score, outcome, submitted_at')
    .eq('patient_id', patientId)
    .order('cycle_due_on', { ascending: false })
    .limit(1)
  if (error) throw error
  const row = (data ?? [])[0] as LastReview | undefined
  if (!row) return null
  return { ...row, answers: Array.isArray(row.answers) ? row.answers : [], score: row.score == null ? null : Number(row.score) }
}

/**
 * Whether today's daily check-in is done — for a Home badge. Never throws:
 * on a read error it answers false (the badge just shows the check-in).
 */
export async function isDailyCheckinDone(patientId: string, date: Date = new Date(), tz?: string | null): Promise<boolean> {
  if (!patientId) return false
  try {
    const { count, error } = await supabase
      .from('daily_checkins')
      .select('id', { count: 'exact', head: true })
      .eq('patient_id', patientId)
      .eq('local_date', dayKeyIn(date, validZone(tz)))
    if (error) throw error
    return (count ?? 0) > 0
  } catch (e) {
    console.warn('[checkin] done-today check failed:', e)
    return false
  }
}

/**
 * Daily + monthly status in one call, for Home (badges, a "review ready" hint).
 * Never throws: unknown reads fall back to "not done" / the patient's own dates.
 */
export async function getCheckinStatus(
  patient: Pick<Patient, 'id' | 'created_at' | 'monthly_review_due_on'>,
  now: Date = new Date(),
): Promise<{ dailyDone: boolean; monthly: MonthlyStatus }> {
  const [dailyDone, lastReview] = await Promise.all([
    isDailyCheckinDone(patient.id, now),
    fetchLastReview(patient.id).catch(() => null),
  ])
  return {
    dailyDone,
    monthly: monthlyStatus({
      dueOn: patient.monthly_review_due_on ?? null,
      createdAt: patient.created_at,
      lastCycleDueOn: lastReview?.cycle_due_on ?? null,
    }, now),
  }
}

export type SaveResult = 'saved' | 'already'

type PatientForDaily = Pick<Patient, 'id' | 'last_check_in' | 'check_in_streak'> & { timezone?: string | null }

/**
 * Save today's daily check-in. 'already' when today's row exists (one per
 * actual local day — no second answer, no backfill). Throws when the
 * check-in itself could not be saved. Raises NO alerts.
 */
export async function saveDailyCheckin(
  patient: PatientForDaily, answers: DailyAnswers, now: Date = new Date(), source: ResponseSource = 'self',
): Promise<SaveResult> {
  const actor = currentActor()
  const nowIso = now.toISOString()
  if (source === 'caregiver_observed' && (answers.feeling != null || answers.energy != null)) {
    throw new Error('An observed check-in carries no feeling or energy answer')
  }

  const { error } = await supabase.from('daily_checkins').insert({
    patient_id: patient.id,
    // The patient's own calendar day, wherever the caregiver helping is.
    local_date: dayKeyIn(now, validZone(patient.timezone)),
    // 'self' is the column default: a patient's own check-in stays the same
    // insert as before (and works before the migration is applied).
    ...(source !== 'self' ? { response_source: source } : {}),
    feeling: answers.feeling,
    energy: answers.energy,
    unusual: answers.unusual,
    note: cleanNote(answers),
    question_set_version: DAILY_QUESTION_SET_VERSION,
    author_id: actor.id,
    submitted_at: nowIso,
  })
  if (error) {
    if (error.code === UNIQUE_VIOLATION) return 'already'
    throw error
  }

  // ── Caregiver compatibility (check_ins + check_in_responses + patients) ──
  const { data: checkIn, error: checkInError } = await supabase
    .from('check_ins')
    .insert({ patient_id: patient.id, scheduled_at: nowIso, due_by: nowIso, status: 'completed', completed_at: nowIso })
    .select('id')
    .single()
  if (checkInError || !checkIn) {
    console.warn('[checkin] legacy check_ins row not written:', checkInError?.message)
  } else {
    const { error: responsesError } = await supabase.from('check_in_responses').insert(
      compatResponses(answers).map((r) => ({ ...r, check_in_id: checkIn.id, patient_id: patient.id })),
    )
    if (responsesError) console.warn('[checkin] legacy responses not written:', responsesError.message)
  }

  const { error: patientError } = await supabase
    .from('patients')
    .update({
      last_check_in: nowIso,
      next_check_in: nextCheckInAt(now).toISOString(),
      check_in_streak: nextStreak(patient.last_check_in, patient.check_in_streak, now),
    })
    .eq('id', patient.id)
  if (patientError) console.warn('[checkin] patient check-in fields not updated:', patientError.message)

  recordActivity(patient.id, 'daily_checkin_completed', { local_date: dayKeyIn(now, validZone(patient.timezone)), source })
  return 'saved'
}

export interface MonthlySaveInput {
  /** The due date being answered ('YYYY-MM-DD'). */
  cycleDueOn: string
  answers: ScoredAnswer[]
  score: number | null
  outcome: MonthlyOutcome
}

/**
 * Save a monthly review and lock the next one until a month after this due
 * date. 'already' when this cycle was answered. Throws when the review itself
 * could not be saved.
 */
export async function saveMonthlyReview(
  patientId: string, input: MonthlySaveInput, now: Date = new Date(), source: 'self' | 'caregiver_told' = 'self',
): Promise<SaveResult> {
  const { error } = await supabase.from('monthly_reviews').insert({
    patient_id: patientId,
    ...(source !== 'self' ? { response_source: source } : {}),
    cycle_due_on: input.cycleDueOn,
    question_bank_version: MONTHLY_BANK_VERSION,
    answers: input.answers,
    score: input.score,
    outcome: input.outcome,
    author_id: currentActor().id,
    submitted_at: now.toISOString(),
  })
  let result: SaveResult = 'saved'
  if (error) {
    if (error.code !== UNIQUE_VIOLATION) throw error
    result = 'already'
  }
  const { error: patientError } = await supabase
    .from('patients')
    .update({ monthly_review_due_on: addMonthsKey(input.cycleDueOn, 1) })
    .eq('id', patientId)
  // The landing repairs a missed update from the saved review (schedule.ts).
  if (patientError) console.warn('[checkin] next monthly due date not saved:', patientError.message)
  return result
}
