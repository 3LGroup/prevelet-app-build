/**
 * Reminders — display text. Saved values (titles, codes, enums) are never
 * translated in the database; everything is translated here, at display.
 */
import type { Reminder, ReminderKind, ReminderRepeat } from '../../types/database'
import { t, tCount, fmtDate, fmtTime } from '../i18n'
import { startOfDay } from '../dates'
import { labTest, type LabTest } from './labCatalog'
import { specialty, specialtyKey } from './specialties'
import { phaseOf, appointmentAt, type ReminderPhase } from './rules'

const KIND_KEY: Record<ReminderKind, string> = {
  appointment: 'rem.kind.appointment',
  lab: 'rem.kind.lab',
  personal: 'rem.kind.personal',
}
export const kindLabel = (k: ReminderKind) => t(KIND_KEY[k])

const REPEAT_KEY: Record<ReminderRepeat, string> = {
  never: 'rem.repeat.never',
  daily: 'rem.repeat.daily',
  weekly: 'rem.repeat.weekly',
  monthly: 'rem.repeat.monthly',
}
export const repeatLabel = (r: ReminderRepeat) => t(REPEAT_KEY[r])

/** "Every 6 months" / "كل 6 أشهر". */
export const intervalLabel = (months: number) => tCount('rem.everyMonths', months)
/** "6 months" / "6 أشهر". */
export const monthsLabel = (months: number) => tCount('rem.months', months)

/** A library test's listed interval(s): "Every 6 months" / "Every 6 or 12 months". */
export function libraryIntervalText(test: LabTest): string {
  return test.intervals.length > 1
    ? t('rem.everyEither', { a: test.intervals[0], b: test.intervals[1] })
    : intervalLabel(test.intervals[0])
}

/** The library name of a test in the app language; a custom test keeps its own name. */
export function labName(code: string | null | undefined, fallback: string): string {
  const test = labTest(code)
  return test ? t(test.nameKey) : fallback
}

/** What the reminder is about, in the app language: "Cardiology", "HbA1c", "Call clinic". */
export function displayTitle(r: Pick<Reminder, 'kind' | 'title' | 'test_code' | 'specialty'>): string {
  if (r.kind === 'lab') return labName(r.test_code, r.title)
  if (r.kind === 'appointment') {
    const s = specialty(r.specialty)
    if (s) return t(specialtyKey(s.code))
  }
  return r.title
}

const sameYear = (d: Date, now: Date) => d.getFullYear() === now.getFullYear()

/** "20 October" (+ year when not this year). */
export function dateLong(d: Date, now: Date = new Date()): string {
  return fmtDate(d, sameYear(d, now) ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' })
}

/** "3 Nov" (+ year when not this year). */
export function dateShort(d: Date, now: Date = new Date()): string {
  return fmtDate(d, sameYear(d, now) ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' })
}

/** "Today", "Tomorrow", "Yesterday", a weekday within the coming week, else the date. */
export function dayLabel(d: Date, now: Date = new Date()): string {
  const diff = Math.round((startOfDay(d).getTime() - startOfDay(now).getTime()) / 864e5)
  if (diff === 0) return t('common.today')
  if (diff === 1) return t('common.tomorrow')
  if (diff === -1) return t('common.yesterday')
  if (diff > 1 && diff < 7) return fmtDate(d, { weekday: 'long' })
  return dateLong(d, now)
}

/** "Friday 4:00 PM", "Today 9:00 AM", "20 October 4:00 PM". */
export function whenLabel(d: Date, now: Date = new Date()): string {
  return t('rem.dayTime', { day: dayLabel(d, now), time: fmtTime(d) })
}

/** "Monday 20 October 2026, 10:00 AM" — the full form for the detail screen. */
export function fullWhen(d: Date): string {
  return t('rem.dateAtTime', {
    date: fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    time: fmtTime(d),
  })
}

/** "Monday 20 October 2026" */
export function fullDate(d: Date): string {
  return fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

const dot = (parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ')

/**
 * The landing-row line under the type:
 *   Appointment        "Cardiology · 20 October · 10:00 AM"
 *   Lab Test           "Thyroid function · Due 3 Nov" / "… · Booked · 5 Nov · 9:00 AM"
 *   Personal reminder  "Call clinic · Friday 4:00 PM · Weekly"
 */
export function rowSubtitle(r: Reminder, now: Date = new Date(), phase: ReminderPhase = phaseOf(r, now)): string {
  const name = displayTitle(r)
  const appt = appointmentAt(r)
  const due = r.due_at ? new Date(r.due_at) : null
  switch (phase) {
    case 'appointment':
    case 'appointment_past':
      return dot([name, appt && dateLong(appt, now), appt && fmtTime(appt)])
    case 'booking_prompt':
      return dot([name, due && t('rem.sub.bookOn', { date: dateLong(due, now) })])
    case 'lab_due':
      return dot([name, due && t('rem.sub.due', { date: dateShort(due, now) })])
    case 'lab_booked':
      return dot([name, t('rem.status.booked'), appt && dateShort(appt, now), appt && fmtTime(appt)])
    case 'lab_results':
      return dot([name, t('rem.sub.resultsPrompt')])
    case 'personal':
      return dot([name, due && whenLabel(due, now), r.repeat !== 'never' && repeatLabel(r.repeat)])
    case 'done':
      return dot([name, r.completed_at && t('rem.sub.doneOn', { date: dateShort(new Date(r.completed_at), now) })])
    case 'cancelled':
      return dot([name, t('rem.status.cancelled')])
  }
}

/** "Based on reviewed guidance" / "Set by your clinician" — or null for the person's own schedule. */
export function sourceLabel(r: Pick<Reminder, 'source'>): string | null {
  if (r.source === 'guidance') return t('rem.source.guidance')
  if (r.source === 'clinician') return t('rem.source.clinician')
  return null
}

/** "Created by you" / "Added by Sara" / "Added by your care team". */
export function authorLabel(r: Pick<Reminder, 'created_by' | 'author_name'>, myId: string | null): string {
  if (myId && r.created_by === myId) return t('rem.createdByYou')
  if (r.author_name) return t('rem.addedBy', { name: r.author_name })
  return t('rem.addedByCareTeam')
}

/** Status line for the detail screen. */
export function statusLabel(phase: ReminderPhase): string {
  switch (phase) {
    case 'booking_prompt':
    case 'lab_due': return t('rem.status.notBooked')
    case 'appointment':
    case 'lab_booked': return t('rem.status.booked')
    case 'lab_results': return t('rem.status.awaitingResults')
    case 'appointment_past': return t('rem.status.past')
    case 'done': return t('rem.status.done')
    case 'cancelled': return t('rem.status.cancelled')
    default: return t('rem.status.active')
  }
}
