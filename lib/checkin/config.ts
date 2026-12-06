/**
 * Check-in configuration — every tunable number for the Daily Check-in and
 * the Monthly Health Review lives HERE, so clinical review (File 06 §10) can
 * change it in one place.
 *
 * ⚠️ PROVISIONAL. None of these values is clinically approved. File 04 §09
 * says the 0–24 / 25–49 / 50+ bands were "expressly unvalidated prototypes";
 * they are the starting point only. Change the numbers here, never at a call
 * site.
 */

/** Saved with every daily check-in (daily_checkins.question_set_version). */
export const DAILY_QUESTION_SET_VERSION = 'daily-v1'

/**
 * The Daily Check in Review on the Check-in landing (V1 backend spec 3.3):
 * at least `minDays` of the last `windowDays` local days (today included) have
 * a check-in with feeling = not_great OR energy = low. Missing days count as
 * nothing, never as a low day. Descriptive only: no referral, no caregiver
 * alert, no escalation.
 */
export const LOW_WELLBEING_PATTERN = {
  windowDays: 7,
  minDays: 4,
} as const

/**
 * Monthly Concern Score → outcome. PROVISIONAL cut-offs (File 04 §09):
 *   score <  watchFrom                         → no_concerns
 *   watchFrom ≤ score < consultFrom            → watch
 *   score ≥ consultFrom, first occurrence      → watch
 *   score ≥ consultFrom AND the previous review
 *     scored ≥ persistentPreviousFrom          → consult ("persistent")
 * The person never sees the score.
 */
export const MONTHLY_OUTCOME = {
  watchFrom: 25,
  consultFrom: 50,
  persistentPreviousFrom: 25,
} as const

/** With no due date on file, the first review is due this long after sign-up. */
export const FIRST_REVIEW_AFTER_DAYS = 30

/** At most this many condition-specific items in one monthly review, in total. */
export const MAX_CONDITION_ITEMS = 3

/** Local reminder times (24 h clock). */
export const REMINDERS = {
  /** The single gentle daily reminder, only if today's check-in isn't done. */
  dailyHour: 18,
  dailyMinute: 0,
  /** Daily reminders are scheduled for today (if still open) plus this many days ahead. */
  dailyDaysAhead: 2,
  /** The ONE monthly notification, on the due date. */
  monthlyHour: 10,
  monthlyMinute: 0,
} as const

/** patients.next_check_in after a daily check-in: tomorrow at this local hour. */
export const NEXT_CHECK_IN_HOUR = 9

/** Optional notes stay short. */
export const NOTE_MAX_LENGTH = 280

/** Auto-advance after a choice on a simple step (gentle, 150–250 ms motion). */
export const AUTO_ADVANCE_MS = 220
