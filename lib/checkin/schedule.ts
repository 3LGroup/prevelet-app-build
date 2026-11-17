/**
 * When the Monthly Health Review is due, and which check-in notifications
 * should exist. Pure: dates are LOCAL calendar days ('YYYY-MM-DD' keys).
 *
 * Monthly (File 04 §09, File 01 §07): locked before its due date; once due it
 * stays open until completed; finishing locks it until next month's due date
 * (patients.monthly_review_due_on = due + 1 month). With no date on file the
 * first review is due 30 days after sign-up — or now, if that has passed.
 */
import { localDateKey, addDays, addMonths, parseDateKey, startOfDay } from '../dates'
import { FIRST_REVIEW_AFTER_DAYS, REMINDERS } from './config'

const KEY = /^\d{4}-\d{2}-\d{2}/

/** A date key `n` calendar months later (31 Jan + 1 → 28/29 Feb). */
export function addMonthsKey(key: string, n: number): string {
  return localDateKey(addMonths(parseDateKey(key.slice(0, 10)), n))
}

export interface MonthlyInputs {
  /** patients.monthly_review_due_on */
  dueOn?: string | null
  /** patients.created_at */
  createdAt?: string | null
  /** The latest monthly_reviews.cycle_due_on, if any. */
  lastCycleDueOn?: string | null
}

/**
 * The due date of the review the person should answer next, and whether it
 * is a FIXED date. A first review whose 30-day date has already passed is
 * "due now": its date floats with today until answered, so it must not get a
 * scheduled notification (that would repeat every day).
 */
export function monthlyDue(i: MonthlyInputs, today: Date = new Date()): { dueOn: string; fixed: boolean } {
  const todayKey = localDateKey(today)
  const last = i.lastCycleDueOn && KEY.test(i.lastCycleDueOn) ? i.lastCycleDueOn.slice(0, 10) : null
  let due: string
  let fixed = true
  if (i.dueOn && KEY.test(i.dueOn)) {
    due = i.dueOn.slice(0, 10)
  } else if (last) {
    due = addMonthsKey(last, 1)
  } else {
    const created = i.createdAt ? new Date(i.createdAt) : today
    const base = Number.isNaN(created.getTime()) ? today : created
    const first = localDateKey(addDays(startOfDay(base), FIRST_REVIEW_AFTER_DAYS))
    if (first < todayKey) { due = todayKey; fixed = false } else due = first
  }
  // A review for this cycle (or a later one) is already saved — e.g. the
  // patients update failed after the review was written. Move on a month.
  if (last && last >= due) { due = addMonthsKey(last, 1); fixed = true }
  return { dueOn: due, fixed }
}

export function monthlyDueKey(i: MonthlyInputs, today: Date = new Date()): string {
  return monthlyDue(i, today).dueOn
}

export type MonthlyStatus = {
  dueOn: string
  status: 'locked' | 'due'
  /** False for a floating "due now" date — no scheduled notification for it. */
  notifiable: boolean
}

export function monthlyStatus(i: MonthlyInputs, today: Date = new Date()): MonthlyStatus {
  const { dueOn, fixed } = monthlyDue(i, today)
  return { dueOn, status: localDateKey(today) >= dueOn ? 'due' : 'locked', notifiable: fixed }
}

// ── Notifications ───────────────────────────────────────────────────────────

/** Every check-in notification id starts with this (services/notifications namespaces). */
export const CHECKIN_PREFIX = 'checkin:'
export const dailyReminderId = (dateKey: string) => `${CHECKIN_PREFIX}daily:${dateKey}`
export const monthlyReminderId = (dueKey: string) => `${CHECKIN_PREFIX}monthly:${dueKey}`

export interface PlannedNotification {
  identifier: string
  kind: 'daily' | 'monthly'
  at: Date
}

export interface ReminderPlanInput {
  now: Date
  /** The person's "Daily check-in reminder" toggle. */
  dailyEnabled: boolean
  dailyDoneToday: boolean
  /**
   * The next FIXED monthly due date ('YYYY-MM-DD'), or null — pass null for a
   * floating "due now" date (MonthlyStatus.notifiable = false).
   */
  monthlyDueOn: string | null
}

const at = (dateKey: string, hour: number, minute: number) => {
  const d = parseDateKey(dateKey)
  d.setHours(hour, minute, 0, 0)
  return d
}

/**
 * The check-in notifications that should be scheduled right now:
 * - one gentle daily reminder at 6 PM for today (unless done or past) and
 *   the next `dailyDaysAhead` days — never a repeat on the same day;
 * - exactly ONE monthly notification, at 10 AM on the due date (none if that
 *   moment has passed — no repeated reminders, no early re-entry).
 */
export function planCheckinReminders(i: ReminderPlanInput): PlannedNotification[] {
  const out: PlannedNotification[] = []
  if (i.dailyEnabled) {
    for (let d = 0; d <= REMINDERS.dailyDaysAhead; d++) {
      if (d === 0 && i.dailyDoneToday) continue
      const key = localDateKey(addDays(startOfDay(i.now), d))
      const when = at(key, REMINDERS.dailyHour, REMINDERS.dailyMinute)
      if (when.getTime() > i.now.getTime()) out.push({ identifier: dailyReminderId(key), kind: 'daily', at: when })
    }
  }
  if (i.monthlyDueOn && KEY.test(i.monthlyDueOn)) {
    const due = i.monthlyDueOn.slice(0, 10)
    const when = at(due, REMINDERS.monthlyHour, REMINDERS.monthlyMinute)
    if (when.getTime() > i.now.getTime()) out.push({ identifier: monthlyReminderId(due), kind: 'monthly', at: when })
  }
  return out
}
