/**
 * Reminders — the rules, as pure functions (File 04 §11, File 01 §06,
 * File 06 §8). No React Native imports: `npm test` runs these under node.
 *
 * Three kinds share one table (`reminders`):
 *
 *   appointment  booked      appointment_at set → ONE push the evening before
 *                             (or 2 h before when that has already gone)
 *                not booked  due_at = the day to be reminded to book →
 *                             ONE push "Time to book your follow-up."
 *   lab          not booked  due_at = due date → a push one week before and
 *                             one on the due date; "I've booked it"
 *                booked      appointment_at set → the day-before push only;
 *                             booking prompts suppressed for this cycle. After
 *                             the appointment: "Done? Upload your results".
 *                             Done → the next cycle: due = test date (or the
 *                             completion date) + interval, not booked.
 *   personal                  due_at + repeat → one push at the time; stays
 *                             Upcoming until Done; Done on a repeat starts the
 *                             next occurrence.
 *
 * Completion model: Done closes the current row (status 'done',
 * completed_at) and, for a lab or a repeating reminder, INSERTS the next
 * occurrence as a new row — so every completed cycle stays in History.
 *
 * All calendar reasoning is in the device's LOCAL time (lib/dates).
 */
import type { Reminder, ReminderRepeat } from '../../types/database'
import { addDays, addMonths, startOfDay } from '../dates'

/** Every timing number in one place (File 06 §10: re-reviewable config). */
export const REMINDER_RULES = {
  /** A booked appointment is announced the evening before, at this hour… */
  dayBeforeHour: 18,
  /** …or this many hours ahead, when the evening before has already passed. */
  shortNoticeHours: 2,
  /** Lab and booking prompts fire at this local hour on their day. */
  promptHour: 9,
  /** Lab not booked: the first reminder this many days before the due date. */
  labLeadDays: 7,
  /** Future occurrences scheduled ahead for a repeating personal reminder,
   *  so it keeps ringing even if the app isn't opened for a while. */
  repeatLookahead: { daily: 3, weekly: 2, monthly: 1 } as Record<Exclude<ReminderRepeat, 'never'>, number>,
  /** Snooze choices. */
  snooze: { hour: 60 * 60e3, day: 24 * 60 * 60e3, week: 7 * 24 * 60 * 60e3 },
} as const

type R = Pick<Reminder, 'kind' | 'status' | 'booked' | 'appointment_at' | 'due_at' | 'repeat' | 'enabled'>

// ── Phase ───────────────────────────────────────────────────────────────────

export type ReminderPhase =
  | 'appointment'       // booked appointment, still ahead (through the end of its day)
  | 'appointment_past'  // booked appointment after its day → History
  | 'booking_prompt'    // appointment not booked yet — "remind me to book"
  | 'lab_due'           // lab test, not booked
  | 'lab_booked'        // lab test booked, appointment ahead
  | 'lab_results'       // lab appointment has passed — "Done? Upload your results"
  | 'personal'
  | 'done'
  | 'cancelled'

export function appointmentAt(r: Pick<Reminder, 'booked' | 'appointment_at'>): Date | null {
  return r.booked && r.appointment_at ? new Date(r.appointment_at) : null
}

export function phaseOf(r: Pick<R, 'kind' | 'status' | 'booked' | 'appointment_at'>, now: Date = new Date()): ReminderPhase {
  if (r.status === 'done') return 'done'
  if (r.status === 'cancelled') return 'cancelled'
  const appt = appointmentAt(r)
  if (r.kind === 'appointment') {
    if (!appt) return 'booking_prompt'
    return appt.getTime() >= startOfDay(now).getTime() ? 'appointment' : 'appointment_past'
  }
  if (r.kind === 'lab') {
    if (!appt) return 'lab_due'
    return appt.getTime() > now.getTime() ? 'lab_booked' : 'lab_results'
  }
  return 'personal'
}

/** In the primary (Upcoming) view? Completed, cancelled and past appointments go to History. */
export function isUpcoming(r: Pick<R, 'kind' | 'status' | 'booked' | 'appointment_at'>, now: Date = new Date()): boolean {
  const p = phaseOf(r, now)
  return p !== 'done' && p !== 'cancelled' && p !== 'appointment_past'
}

/** The time a reminder is "about": the appointment when booked, else the due time. */
export function relevantTime(r: Pick<R, 'booked' | 'appointment_at' | 'due_at'>): Date | null {
  const appt = appointmentAt(r)
  if (appt) return appt
  return r.due_at ? new Date(r.due_at) : null
}

/** Upcoming, soonest first (overdue items naturally lead). Undated items last. */
export function sortUpcoming<T extends Pick<R, 'booked' | 'appointment_at' | 'due_at'>>(list: T[]): T[] {
  const key = (r: T) => relevantTime(r)?.getTime() ?? Number.POSITIVE_INFINITY
  return [...list].sort((a, b) => key(a) - key(b))
}

/** History, newest first: by completion, else by the time it was about. */
export function sortHistory<T extends Pick<Reminder, 'booked' | 'appointment_at' | 'due_at' | 'completed_at' | 'updated_at'>>(list: T[]): T[] {
  const key = (r: T) => new Date(r.completed_at ?? relevantTime(r)?.toISOString() ?? r.updated_at).getTime()
  return [...list].sort((a, b) => key(b) - key(a))
}

// ── Calendar ────────────────────────────────────────────────────────────────

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/** Local `hour`:00 on `d`'s day. */
export function atHour(d: Date, hour: number, minute = 0): Date {
  const x = startOfDay(d)
  x.setHours(hour, minute, 0, 0)
  return x
}

/** The k-th occurrence of a repeating time, counted from the anchor (k = 0 is the anchor). */
export function occurrence(anchor: Date, repeat: ReminderRepeat, k: number): Date {
  switch (repeat) {
    case 'daily': return addDays(anchor, k)
    case 'weekly': return addDays(anchor, 7 * k)
    // From the anchor every time, so 31 Jan → 28 Feb → 31 Mar (clamped, no drift within a series).
    case 'monthly': return addMonths(anchor, k)
    default: return new Date(anchor)
  }
}

/**
 * The next occurrence strictly after `after`, at least one step past the
 * anchor — so Done pressed early (Thursday, for a Friday weekly) moves to the
 * following Friday, and Done pressed days late skips the missed ones.
 */
export function nextOccurrence(anchor: Date, repeat: ReminderRepeat, after: Date): Date {
  if (repeat === 'never') return new Date(anchor)
  for (let k = 1; k < 100000; k++) {
    const d = occurrence(anchor, repeat, k)
    if (d.getTime() > after.getTime()) return d
  }
  return occurrence(anchor, repeat, 1)
}

/** The next `n` occurrences that are still ahead of `now` (the anchor itself when it is). */
export function upcomingOccurrences(anchor: Date, repeat: ReminderRepeat, now: Date, n: number): Date[] {
  if (repeat === 'never') return anchor.getTime() > now.getTime() ? [anchor] : []
  const out: Date[] = []
  let k = 0
  while (occurrence(anchor, repeat, k).getTime() <= now.getTime() && k < 100000) k++
  while (out.length < n) out.push(occurrence(anchor, repeat, k++))
  return out
}

/** A lab cycle's due date: `interval` months after `base`, at the prompt hour. */
export function labDueAfter(base: Date, intervalMonths: number): Date {
  return atHour(addMonths(startOfDay(base), intervalMonths), REMINDER_RULES.promptHour)
}

/**
 * The first due date of a new lab reminder: last test + interval, or today +
 * interval when the last test isn't known. A due date already behind us
 * becomes today — the test is due now, and a past date would never remind.
 */
export function initialLabDue(lastTest: Date | null, intervalMonths: number, now: Date = new Date()): Date {
  const due = labDueAfter(lastTest ?? now, intervalMonths)
  const today = atHour(now, REMINDER_RULES.promptHour)
  return due.getTime() < today.getTime() ? today : due
}

// ── Notifications ───────────────────────────────────────────────────────────

/** Which message a notification carries (texts are built in schedule.ts). */
export type NoticeMessage =
  | 'appt_tomorrow'   // "Your {appointment} appointment is tomorrow at {time}."
  | 'appt_today'      // "Your {appointment} appointment is today at {time}."
  | 'book'            // "Time to book your follow-up."
  | 'lab_soon'        // "Your lab test is due soon."
  | 'lab_today'       // "Your {test} is due today."
  | 'lab_overdue'     // "Your {test} is due." (a snooze past the due date)
  | 'personal'        // the reminder's own text

export interface PlannedNotice {
  /** Unique within the reminder; the notification id is `reminder:<id>:<slot>`. */
  slot: string
  at: Date
  message: NoticeMessage
}

/**
 * The single reminder for a booked appointment: 18:00 the evening before;
 * when that has passed (booked at short notice), 2 hours before; nothing when
 * even that has passed.
 */
export function dayBeforeNotice(appt: Date, now: Date = new Date()): PlannedNotice | null {
  const eve = atHour(addDays(startOfDay(appt), -1), REMINDER_RULES.dayBeforeHour)
  if (eve.getTime() > now.getTime()) return { slot: 'appt', at: eve, message: 'appt_tomorrow' }
  const soon = new Date(appt.getTime() - REMINDER_RULES.shortNoticeHours * 3600e3)
  if (soon.getTime() > now.getTime()) {
    return { slot: 'appt', at: soon, message: isSameDay(soon, appt) ? 'appt_today' : 'appt_tomorrow' }
  }
  return null
}

/** Phases that offer Snooze (booked appointments don't: the reminder IS the appointment). */
export function canSnooze(phase: ReminderPhase): boolean {
  return phase === 'lab_due' || phase === 'booking_prompt' || phase === 'personal'
}

/**
 * Everything this reminder should push from `now` on, soonest first.
 * Nothing for a done, cancelled or notifications-off reminder. A snooze (a
 * per-device "remind me later") replaces whatever would have fired before it
 * with one push at the snooze time.
 */
export function notificationPlan(r: R, now: Date = new Date(), snoozedUntil?: Date | null): PlannedNotice[] {
  if (!r.enabled || r.status !== 'active') return []
  const phase = phaseOf(r, now)
  const due = r.due_at ? new Date(r.due_at) : null
  const ahead = (d: Date) => d.getTime() > now.getTime()
  let plan: PlannedNotice[] = []

  switch (phase) {
    case 'appointment':
    case 'lab_booked': {
      const n = dayBeforeNotice(appointmentAt(r)!, now)
      if (n) plan.push(n)
      break
    }
    case 'booking_prompt':
      if (due && ahead(due)) plan.push({ slot: 'book', at: due, message: 'book' })
      break
    case 'lab_due':
      if (due) {
        const lead = addDays(due, -REMINDER_RULES.labLeadDays)
        if (ahead(lead)) plan.push({ slot: 'lab_soon', at: lead, message: 'lab_soon' })
        if (ahead(due)) plan.push({ slot: 'lab_due', at: due, message: 'lab_today' })
      }
      break
    case 'personal':
      if (due) {
        const n = r.repeat === 'never' ? 1 : REMINDER_RULES.repeatLookahead[r.repeat]
        upcomingOccurrences(due, r.repeat, now, n)
          .forEach((at, i) => plan.push({ slot: `due:${i}`, at, message: 'personal' }))
      }
      break
    default:
      break
  }

  if (snoozedUntil && ahead(snoozedUntil) && canSnooze(phase)) {
    const message: NoticeMessage = phase === 'personal' ? 'personal'
      : phase === 'booking_prompt' ? 'book'
      : !due || snoozedUntil.getTime() < startOfDay(due).getTime() ? 'lab_soon'
      : isSameDay(snoozedUntil, due) ? 'lab_today' : 'lab_overdue'
    plan = [{ slot: 'snooze', at: snoozedUntil, message }, ...plan.filter((p) => p.at.getTime() > snoozedUntil.getTime())]
  }
  return plan.sort((a, b) => a.at.getTime() - b.at.getTime())
}

// ── Completion and booking ──────────────────────────────────────────────────

type Row = Omit<Reminder, 'id' | 'created_at' | 'updated_at'>

/**
 * The row that continues the series after Done, or null when nothing repeats.
 *  - lab: due = the test date (when it has passed) or the completion date,
 *    + interval; not booked.
 *  - personal repeat: the next occurrence after now.
 * The schedule's authorship and settings carry over; the caller stamps the
 * time zone.
 */
export function nextCycle(r: Reminder, now: Date = new Date()): Row | null {
  let due: Date | null = null
  if (r.kind === 'lab' && r.interval_months) {
    const appt = appointmentAt(r)
    const base = appt && appt.getTime() <= now.getTime() ? appt : now
    due = labDueAfter(base, r.interval_months)
  } else if (r.kind === 'personal' && r.repeat !== 'never' && r.due_at) {
    due = nextOccurrence(new Date(r.due_at), r.repeat, now)
  }
  if (!due) return null
  return {
    patient_id: r.patient_id,
    kind: r.kind,
    title: r.title,
    specialty: r.specialty,
    location: r.location,
    notes: r.notes,
    test_code: r.test_code,
    interval_months: r.interval_months,
    repeat: r.repeat,
    due_at: due.toISOString(),
    booked: false,
    appointment_at: null,
    status: 'active',
    enabled: r.enabled,
    source: r.source,
    timezone: r.timezone,
    created_by: r.created_by,
    author_name: r.author_name,
    completed_at: null,
  }
}

/** Snooze until: now + the chosen step. */
export function snoozeUntil(choice: 'hour' | 'day' | 'week', now: Date = new Date()): Date {
  return new Date(now.getTime() + REMINDER_RULES.snooze[choice])
}

/** Combine a calendar day from `day` with the clock time of `time` (local). */
export function combineDateTime(day: Date, time: Date): Date {
  const x = startOfDay(day)
  x.setHours(time.getHours(), time.getMinutes(), 0, 0)
  return x
}
