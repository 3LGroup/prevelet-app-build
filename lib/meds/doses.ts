/**
 * The medication dose model (File 04 §04–§05). Pure functions — the Home
 * medication card, My Medications, the Records adherence card, the physician
 * report and the server scheduler all read doses the same way.
 *
 * A scheduled dose is (medication, local calendar day, "HH:MM"). Its identity
 * is `doseKey`, which is also `medication_logs.dose_key` — a unique index makes
 * a second confirmation of the same dose impossible (a genuinely additional
 * dose is written with additional_dose = true).
 *
 * Timing windows are provisional product rules, kept here so clinical review
 * can change them in one place.
 *
 * Time zone: every function takes the PATIENT's IANA zone (`tz`,
 * patients.timezone). A caregiver in another country must see — and confirm —
 * the same 08:00 dose, with the same key, as the patient and the server
 * scheduler. Without `tz` the device zone is used (the patient's own phone).
 */
import type { Medication, MedicationChange, MedicationLog, ScheduleChange } from '../../types/database'
import { addDaysIn, dayKeyIn, partsIn, startOfDayIn, wallToDate } from './zone'
import { isDoseDay } from '../../supabase/functions/_shared/doseRules'

/** A dose appears on Home this long before it is due. */
export const SHOW_BEFORE_MIN = 30
/** One gentle follow-up (and the caregiver push) this long after it was due. */
export const FOLLOW_UP_AFTER_MIN = 30
/** Confirmed from this long before the scheduled time... (V1 backend spec 3.1: T−30 to T+60 inclusive) */
export const ON_TIME_BEFORE_MIN = 30
/** ...to this long after it = "on time"; later than this and within 24 h = "late". */
export const ON_TIME_AFTER_MIN = 60

const pad = (n: number) => String(n).padStart(2, '0')

/** `${medicationId}|YYYY-MM-DDTHH:MM` in the patient's local time. */
export function doseKey(medicationId: string, scheduled: Date, tz?: string): string {
  const p = partsIn(scheduled, tz)
  return `${medicationId}|${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`
}

/** "HH:MM" → that time on the patient's calendar day of `day`. Null for a malformed time. */
export function atTime(day: Date, hhmm: string, tz?: string): Date | null {
  const [h, m] = hhmm.split(':').map(Number)
  if (!Number.isFinite(h) || h < 0 || h > 23) return null
  const p = partsIn(day, tz)
  return wallToDate(p.y, p.m, p.d, h, Number.isFinite(m) ? m : 0, tz)
}

export function isPrn(med: Pick<Medication, 'duration_type' | 'frequency'>): boolean {
  return med.duration_type === 'as_needed' || med.frequency === 'as_needed'
}

/** Is the course running on this local day? (start/end dates, stop time, status). */
export function isActiveOn(med: Medication, day: Date, tz?: string): boolean {
  if (med.status === 'entered_in_error') return false
  const key = dayKeyIn(day, tz)
  if (med.start_date && key < med.start_date.slice(0, 10)) return false
  if (med.end_date && key > med.end_date.slice(0, 10)) return false
  if (med.stopped_at && key > dayKeyIn(new Date(med.stopped_at), tz)) return false
  if ((med.status === 'completed' || med.status === 'stopped') && !med.stopped_at && !med.end_date) return false
  return true
}

/** Currently active (shown in active views, reminded, counted going forward). */
export function isCurrent(med: Medication, now: Date = new Date(), tz?: string): boolean {
  if (med.status && med.status !== 'active') return false
  return isActiveOn(med, now, tz)
}

/**
 * Attach each course's schedule edits (medication_changes 'schedule_changed')
 * so past days are computed with the times in force on them. Only changes
 * after the earliest day you'll compute are needed.
 */
export function withScheduleHistory(meds: Medication[], changes: MedicationChange[]): Medication[] {
  const byMed = new Map<string, ScheduleChange[]>()
  for (const c of changes) {
    if (c.change_type !== 'schedule_changed') continue
    const prev = (c.previous as { times?: unknown } | null)?.times
    const cur = (c.current as { times?: unknown } | null)?.times
    if (!Array.isArray(prev) || !Array.isArray(cur)) continue
    const list = byMed.get(c.medication_id) ?? []
    list.push({ at: c.effective_at, previous: prev as string[], current: cur as string[] })
    byMed.set(c.medication_id, list)
  }
  return meds.map((m) => {
    const h = byMed.get(m.id)
    return h ? { ...m, schedule_history: h.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) } : m
  })
}

/** [from, to) instants and the times in force between them; the last one is today's schedule. */
function scheduleSegments(med: Medication): { from: number; to: number; times: string[] }[] {
  const h = med.schedule_history
  if (!h?.length) return [{ from: -Infinity, to: Infinity, times: med.times || [] }]
  const out = [{ from: -Infinity, to: Date.parse(h[0].at), times: h[0].previous }]
  for (let i = 0; i < h.length; i++) {
    const to = i + 1 < h.length ? Date.parse(h[i + 1].at) : Infinity
    out.push({ from: Date.parse(h[i].at), to, times: i + 1 < h.length ? h[i].current : (med.times || []) })
  }
  return out
}

export interface ScheduledDose {
  medication: Medication
  scheduled: Date
  key: string
  /** The confirmation for this dose, if any (taken / skipped). */
  log?: MedicationLog
}

/** Find the log for a dose: by dose_key, or (legacy rows) by scheduled time within ±30 min. */
export function findLog(logs: MedicationLog[], med: Medication, scheduled: Date, tz?: string): MedicationLog | undefined {
  const key = doseKey(med.id, scheduled, tz)
  const byKey = logs.find((l) => l.dose_key === key && !l.additional_dose)
  if (byKey) return byKey
  return logs.find((l) =>
    !l.dose_key && !l.is_prn && l.medication_id === med.id &&
    Math.abs(new Date(l.scheduled_time).getTime() - scheduled.getTime()) < 30 * 60_000)
}

/** Every scheduled (non-PRN) dose on a local day, earliest first, with its log. */
export function dosesForDay(meds: Medication[], logs: MedicationLog[], day: Date, tz?: string): ScheduledDose[] {
  const out: ScheduledDose[] = []
  for (const med of meds) {
    if (isPrn(med) || !isActiveOn(med, day, tz)) continue
    // Every N days / weeks / months: no dose on the days between (founder, 23 Nov 2026).
    if (!isDoseDay(dayKeyIn(day, tz), med.start_date ?? null, med.repeat_every, med.repeat_unit)) continue
    const seen = new Set<string>()
    for (const seg of scheduleSegments(med)) {
      for (const hhmm of seg.times) {
        const scheduled = atTime(day, hhmm, tz)
        if (!scheduled) continue
        const t = scheduled.getTime()
        if (t < seg.from || t >= seg.to) continue // not the schedule in force at that moment
        // A course that stopped today keeps only the doses before it stopped.
        if (med.stopped_at && t > new Date(med.stopped_at).getTime()) continue
        const key = doseKey(med.id, scheduled, tz)
        if (seen.has(key)) continue
        seen.add(key)
        out.push({ medication: med, scheduled, key, log: findLog(logs, med, scheduled, tz) })
      }
    }
  }
  return out.sort((a, b) => a.scheduled.getTime() - b.scheduled.getTime())
}

/**
 * A dose with no answer (Taken / Skipped) this long after its time counts as
 * missed (16 Nov 2026 review; it replaces the Oct 2026 "never an automatic
 * missed" rule). Until then it is unconfirmed and stays on the Home card.
 */
export const MISSED_AFTER_HOURS = 24

/** Yesterday's unanswered doses stay on the card until they count as missed. */
export const CARRY_OVER_HOURS = MISSED_AFTER_HOURS

const MISSED_MS = MISSED_AFTER_HOURS * 3600_000
/** True once a dose with no answer has passed the 24-hour mark. */
export const isPastMissedMark = (scheduled: Date, now: Date) => now.getTime() - scheduled.getTime() >= MISSED_MS

/**
 * The doses the Home card can show at `now`, across midnight: today's, a
 * dose from late yesterday still awaiting confirmation (a 23:30 dose must not
 * vanish at 00:00), and an early dose tomorrow that is already within its
 * 30-minute lead (a 00:15 dose shows at 23:45).
 */
export function cardDoses(meds: Medication[], logs: MedicationLog[], now: Date = new Date(), tz?: string): ScheduledDose[] {
  const yesterday = dosesForDay(meds, logs, addDaysIn(now, -1, tz), tz)
    .filter((d) => now.getTime() - d.scheduled.getTime() <= CARRY_OVER_HOURS * 3600_000)
  const tomorrow = dosesForDay(meds, logs, addDaysIn(now, 1, tz), tz)
    .filter((d) => d.scheduled.getTime() - now.getTime() <= SHOW_BEFORE_MIN * 60_000)
  return [...yesterday, ...dosesForDay(meds, logs, now, tz), ...tomorrow]
}

/**
 * Where a dose stands for the Home card:
 *  - 'later'    more than SHOW_BEFORE_MIN away — not on the card yet
 *  - 'upcoming' within SHOW_BEFORE_MIN of its time — shown, no notification yet
 *  - 'due'      at/after its time, before the follow-up — Taken / Skipped / Remind me later
 *  - 'pending'  past the follow-up and still unconfirmed — keeps its "!" until it
 *                counts as missed, 24 h after its time, and leaves the card
 *  - 'taken' / 'skipped' — confirmed; leaves the active card
 */
export type DoseState = 'later' | 'upcoming' | 'due' | 'pending' | 'taken' | 'skipped'

export function doseState(dose: ScheduledDose, now: Date = new Date()): DoseState {
  if (dose.log?.status === 'taken') return 'taken'
  if (dose.log?.status === 'skipped') return 'skipped'
  const mins = (dose.scheduled.getTime() - now.getTime()) / 60_000
  if (mins > SHOW_BEFORE_MIN) return 'later'
  if (mins > 0) return 'upcoming'
  if (mins > -FOLLOW_UP_AFTER_MIN) return 'due'
  return 'pending'
}

/**
 * A scheduled dose still unanswered FOLLOW_UP_AFTER_MIN after its time (and not yet
 * missed): the red dot on a caregiver's card (founder, 24 Nov 2026: "30 minutes is
 * reasonable"). Same doses as the Home card, so the two never disagree.
 */
export function hasLateDose(meds: Medication[], logs: MedicationLog[], now: Date = new Date(), tz?: string): boolean {
  return cardDoses(meds, logs, now, tz).some((d) => doseState(d, now) === 'pending' && !isPastMissedMark(d.scheduled, now))
}

/** Doses that belong on the active Home card right now (upcoming, due, pending).
 *  A dose still unanswered 24 h after its time has become missed and leaves Home. */
export function activeDoses(doses: ScheduledDose[], now: Date = new Date()): ScheduledDose[] {
  return doses.filter((d) => {
    const s = doseState(d, now)
    if (s === 'pending') return !isPastMissedMark(d.scheduled, now)
    return s === 'upcoming' || s === 'due'
  })
}

/** The next scheduled dose after `now` that isn't confirmed — today or tomorrow. */
export function nextDose(meds: Medication[], logs: MedicationLog[], now: Date = new Date(), tz?: string): ScheduledDose | null {
  for (let i = 0; i <= 1; i++) {
    const day = i === 0 ? now : addDaysIn(now, i, tz)
    const next = dosesForDay(meds, logs, day, tz).find((d) => !d.log && d.scheduled.getTime() > now.getTime())
    if (next) return next
  }
  return null
}

export type AdherenceClass = 'on_time' | 'late' | 'skipped' | 'unconfirmed' | 'missed'

/**
 * Classify a past scheduled dose. A late dose counts as taken. A dose with no
 * answer is unconfirmed for its first 24 hours, then missed.
 */
export function classifyDose(dose: ScheduledDose, now: Date = new Date()): AdherenceClass {
  const log = dose.log
  if (!log || log.status === 'unconfirmed' || log.status === 'missed') {
    return isPastMissedMark(dose.scheduled, now) ? 'missed' : 'unconfirmed'
  }
  if (log.status === 'skipped') return 'skipped'
  const actual = new Date(log.taken_at || log.confirmed_at || log.created_at).getTime()
  const offset = actual - dose.scheduled.getTime()
  return offset >= -ON_TIME_BEFORE_MIN * 60_000 && offset <= ON_TIME_AFTER_MIN * 60_000 ? 'on_time' : 'late'
}

export interface AdherenceSummary {
  scheduled: number
  onTime: number
  late: number
  skipped: number
  /** No answer yet, still inside its 24 hours. */
  unconfirmed: number
  /** No answer 24 hours after its time. */
  missed: number
  /** onTime + late */
  taken: number
  /** onTime / scheduled × 100, one decimal; null when nothing was scheduled. */
  onTimePct: number | null
  /** taken / scheduled × 100, one decimal. */
  takenPct: number | null
  /** PRN doses logged in the period (never counted against adherence). */
  prnLogged: number
}

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : null)

/**
 * Adherence over [from, to): every scheduled dose whose time has passed by
 * `now`, with explicit numerator and denominator. A dose with no answer is
 * unconfirmed for 24 hours, then missed.
 */
export function adherenceSummary(
  meds: Medication[], logs: MedicationLog[], from: Date, to: Date, now: Date = new Date(), tz?: string,
): AdherenceSummary {
  const s: AdherenceSummary = { scheduled: 0, onTime: 0, late: 0, skipped: 0, unconfirmed: 0, missed: 0, taken: 0, onTimePct: null, takenPct: null, prnLogged: 0 }
  const end = new Date(Math.min(to.getTime(), now.getTime()))
  let day = startOfDayIn(from, tz)
  while (day.getTime() < end.getTime()) {
    for (const d of dosesForDay(meds, logs, day, tz)) {
      if (d.scheduled.getTime() < from.getTime() || d.scheduled.getTime() >= end.getTime()) continue
      s.scheduled++
      const c = classifyDose(d, now)
      if (c === 'on_time') s.onTime++
      else if (c === 'late') s.late++
      else if (c === 'skipped') s.skipped++
      else if (c === 'missed') s.missed++
      else s.unconfirmed++
    }
    day = startOfDayIn(addDaysIn(day, 1, tz), tz)
  }
  s.taken = s.onTime + s.late
  s.onTimePct = pct(s.onTime, s.scheduled)
  s.takenPct = pct(s.taken, s.scheduled)
  s.prnLogged = logs.filter((l) => l.is_prn && l.status === 'taken'
    && new Date(l.taken_at || l.created_at).getTime() >= from.getTime()
    && new Date(l.taken_at || l.created_at).getTime() < end.getTime()).length
  return s
}

/** Weekly Insights adherence (V1 backend spec 3.2). */
export interface WeeklyAdherence {
  /** Scheduled doses whose 24-hour confirmation window has ended. */
  eligible: number
  /** Confirmed: on time or late. */
  confirmed: number
  /** eligible − confirmed (skipped and unanswered alike). */
  missed: number
  /** confirmed ÷ eligible × 100, rounded to a whole percentage. */
  pct: number
  /** Doses not confirmed, per medicine, most first. */
  byMedicine: { medication: Medication; missed: number }[]
}

/**
 * Medication adherence for Weekly Insights (V1 backend spec 3.2):
 * confirmed ÷ eligible scheduled doses × 100, rounded to a whole number. A dose
 * is eligible once its 24-hour confirmation window has ended by `now`; PRN
 * doses are never scheduled, so never counted. Pass `meds` through
 * withScheduleHistory. Null when nothing is eligible: then no adherence is shown.
 */
export function weeklyAdherence(
  meds: Medication[], logs: MedicationLog[], from: Date, to: Date, now: Date = new Date(), tz?: string,
): WeeklyAdherence | null {
  let eligible = 0, confirmed = 0
  const missedBy = new Map<string, { medication: Medication; missed: number }>()
  const end = new Date(Math.min(to.getTime(), now.getTime() - MISSED_MS))
  let day = startOfDayIn(from, tz)
  while (day.getTime() < end.getTime()) {
    for (const d of dosesForDay(meds, logs, day, tz)) {
      if (d.scheduled.getTime() < from.getTime() || d.scheduled.getTime() >= end.getTime()) continue
      eligible++
      const c = classifyDose(d, now)
      if (c === 'on_time' || c === 'late') { confirmed++; continue }
      const m = missedBy.get(d.medication.id) ?? { medication: d.medication, missed: 0 }
      m.missed++
      missedBy.set(d.medication.id, m)
    }
    day = startOfDayIn(addDaysIn(day, 1, tz), tz)
  }
  if (eligible === 0) return null
  return {
    eligible, confirmed, missed: eligible - confirmed,
    pct: Math.round((confirmed / eligible) * 100),
    byMedicine: [...missedBy.values()].sort((a, b) => b.missed - a.missed),
  }
}

/**
 * The missed doses in [from, to): scheduled, never answered, and 24 hours past
 * their time by `now`. Newest first, for the weekly list and notice.
 */
export function missedDoses(
  meds: Medication[], logs: MedicationLog[], from: Date, to: Date, now: Date = new Date(), tz?: string,
): ScheduledDose[] {
  const out: ScheduledDose[] = []
  const end = new Date(Math.min(to.getTime(), now.getTime()))
  let day = startOfDayIn(from, tz)
  while (day.getTime() < end.getTime()) {
    for (const d of dosesForDay(meds, logs, day, tz)) {
      if (d.scheduled.getTime() < from.getTime() || d.scheduled.getTime() >= end.getTime()) continue
      if (classifyDose(d, now) === 'missed') out.push(d)
    }
    day = startOfDayIn(addDaysIn(day, 1, tz), tz)
  }
  return out.sort((a, b) => b.scheduled.getTime() - a.scheduled.getTime())
}

// ─── Today's history (the chevron under "All caught up!") ──────────────────

/**
 * How a dose reads in a day's history. Like `AdherenceClass`, plus
 * 'scheduled' for a dose whose time hasn't come yet. Late is taken; a passed,
 * unanswered dose is 'unconfirmed' for 24 hours, then 'missed'.
 */
export type HistoryState = AdherenceClass | 'scheduled'

export interface HistoryEntry {
  /** 'scheduled' = a planned dose; 'prn' = an as-needed log; 'additional' = a confirmed extra dose. */
  kind: 'scheduled' | 'prn' | 'additional'
  medication: Medication
  /** The planned time (scheduled doses only). */
  scheduled: Date | null
  /** When it was actually taken / recorded (taken_at, else confirmation time). */
  actual: Date | null
  log?: MedicationLog
  state: HistoryState
  /** Stable React key. */
  key: string
}

/** The time a log says the medication was actually taken (or the dose was answered). */
export function actualTime(log: MedicationLog | undefined): Date | null {
  if (!log) return null
  const at = log.taken_at || log.confirmed_at || log.created_at
  return at ? new Date(at) : null
}

function sameLocalDay(a: Date, b: Date, tz?: string): boolean {
  return dayKeyIn(a, tz) === dayKeyIn(b, tz)
}

/**
 * Every scheduled dose of `day` (answered or not) plus that day's PRN and
 * additional-dose logs, in time order. Unconfirmed doses never silently
 * disappear: a passed dose with no answer is listed as 'unconfirmed', then
 * 'missed' once 24 hours have passed.
 */
export function dayHistory(meds: Medication[], logs: MedicationLog[], day: Date, now: Date = new Date(), tz?: string): HistoryEntry[] {
  const out: HistoryEntry[] = []
  for (const d of dosesForDay(meds, logs, day, tz)) {
    const state: HistoryState = d.log ? classifyDose(d, now) : d.scheduled.getTime() > now.getTime() ? 'scheduled' : classifyDose(d, now)
    out.push({ kind: 'scheduled', medication: d.medication, scheduled: d.scheduled, actual: d.log && d.log.status !== 'skipped' ? actualTime(d.log) : null, log: d.log, state, key: d.key })
  }
  const byId = new Map(meds.map((m) => [m.id, m]))
  for (const l of logs) {
    if (l.status !== 'taken') continue
    const extra = l.is_prn || l.additional_dose
    if (!extra) continue
    const med = byId.get(l.medication_id)
    const at = actualTime(l)
    if (!med || !at || !sameLocalDay(at, day, tz)) continue
    out.push({ kind: l.is_prn ? 'prn' : 'additional', medication: med, scheduled: null, actual: at, log: l, state: 'on_time', key: `log:${l.id}` })
  }
  const when = (e: HistoryEntry) => (e.scheduled ?? e.actual ?? day).getTime()
  return out.sort((a, b) => when(a) - when(b))
}

/**
 * True when the day has at least one scheduled dose and EVERY one of them is
 * confirmed taken (on time or late). Skipped or unanswered doses make it
 * false — the earned encouragement is for confirmed actions only.
 */
export function allScheduledTaken(meds: Medication[], logs: MedicationLog[], day: Date, tz?: string): boolean {
  const doses = dosesForDay(meds, logs, day, tz)
  return doses.length > 0 && doses.every((d) => d.log?.status === 'taken')
}

/** Logs whose actual time falls on the local `day` (for the PRN "today" count). */
export function logsOnDay(logs: MedicationLog[], day: Date, tz?: string): MedicationLog[] {
  return logs.filter((l) => { const at = actualTime(l); return !!at && sameLocalDay(at, day, tz) })
}
