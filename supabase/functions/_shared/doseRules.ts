// The weekly missed-dose count for the server (16 Nov 2026 review).
//
// KEEP IN SYNC with lib/meds/doses.ts: a scheduled, non-PRN dose with no
// Taken / Skipped answer 24 hours after its time counts as missed
// (MISSED_AFTER_HOURS). A log matches a dose by dose_key, or (older rows) by
// medication and a scheduled time within 30 minutes. Plain TypeScript, no Deno
// or React Native imports: the app's tests load this file too.
//
// Simplification against the app: past schedule edits (medication_changes) are
// not replayed here, so a week in which the times changed counts the current
// times. The in-app list is exact.

export const MISSED_AFTER_HOURS = 24

export interface DoseMed {
  id: string
  times: string[] | null
  frequency?: string | null
  duration_type?: string | null
  start_date?: string | null
  end_date?: string | null
  stopped_at?: string | null
  /** Every N days / weeks / months from start_date (20261123020000); 1 day = daily. */
  repeat_every?: number | null
  repeat_unit?: string | null
}

export type RepeatUnit = 'day' | 'week' | 'month'

/**
 * Is `dayKey` ('YYYY-MM-DD', the patient's local day) a dose day for a course
 * that repeats every `every` `unit` from `startKey`? (Founder, 23 Nov 2026:
 * vitamin D every two weeks, some medicines once a month.) Every day when there
 * is no start date or the course is daily. A monthly course falls on the start
 * date's day of the month, or the month's last day when that month is shorter.
 * KEEP: the app (lib/meds/doses.ts) and care-scheduler both call this.
 */
export function isDoseDay(dayKey: string, startKey: string | null | undefined, every?: number | null, unit?: string | null): boolean {
  const n = Math.max(1, Math.floor(Number(every) || 1))
  const u: RepeatUnit = unit === 'week' || unit === 'month' ? unit : 'day'
  if (!startKey || (n === 1 && u === 'day')) return true
  const [y, m, d] = dayKey.slice(0, 10).split('-').map(Number)
  const [ys, ms, ds] = startKey.slice(0, 10).split('-').map(Number)
  const diff = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ys, ms - 1, ds)) / 864e5)
  if (diff < 0) return false
  if (u === 'day') return diff % n === 0
  if (u === 'week') return diff % (7 * n) === 0
  const months = (y - ys) * 12 + (m - ms)
  if (months % n !== 0) return false
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return d === Math.min(ds, lastDay)
}

export interface DoseLog {
  medication_id: string
  dose_key: string | null
  scheduled_time: string
  status: string
  is_prn?: boolean | null
  additional_dose?: boolean | null
}

const pad = (n: number) => String(n).padStart(2, '0')

function partsIn(d: Date, tz: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
  })
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]))
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) }
}

/** The UTC instant of a local wall-clock time in `tz` (two passes settle DST). */
export function zonedToUtc(y: number, m: number, d: number, h: number, mi: number, tz: string): Date {
  let guess = Date.UTC(y, m - 1, d, h, mi)
  for (let i = 0; i < 2; i++) {
    const p = partsIn(new Date(guess), tz)
    guess += Date.UTC(y, m - 1, d, h, mi) - Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi)
  }
  return new Date(guess)
}

/** Sunday 00:00 (local) of the week before the one containing `now`, and the Sunday after it. */
export function lastWeekIn(now: Date, tz: string): { from: Date; to: Date; key: string } {
  const p = partsIn(now, tz)
  const thisSunday = new Date(Date.UTC(p.y, p.m - 1, p.d - p.wd))
  const lastSunday = new Date(thisSunday.getTime() - 7 * 864e5)
  const at = (u: Date) => zonedToUtc(u.getUTCFullYear(), u.getUTCMonth() + 1, u.getUTCDate(), 0, 0, tz)
  const key = `${lastSunday.getUTCFullYear()}-${pad(lastSunday.getUTCMonth() + 1)}-${pad(lastSunday.getUTCDate())}`
  return { from: at(lastSunday), to: at(thisSunday), key }
}

const isPrn = (m: DoseMed) => m.frequency === 'as_needed' || m.duration_type === 'as_needed'

/** Missed doses in [from, to), judged at `now`. */
export function countMissed(meds: DoseMed[], logs: DoseLog[], from: Date, to: Date, now: Date, tz: string): number {
  let missed = 0
  for (let t = from.getTime(); t < to.getTime(); t += 864e5) {
    const day = partsIn(new Date(t + 12 * 3600e3), tz) // midday: safe across DST
    const dayKey = `${day.y}-${pad(day.m)}-${pad(day.d)}`
    for (const m of meds) {
      if (isPrn(m) || !m.times?.length) continue
      if (m.start_date && dayKey < m.start_date) continue
      if (m.end_date && dayKey > m.end_date) continue
      if (!isDoseDay(dayKey, m.start_date, m.repeat_every, m.repeat_unit)) continue
      for (const time of m.times) {
        const [h, rawMi] = time.split(':').map(Number)
        if (!Number.isFinite(h)) continue
        const mi = Number.isFinite(rawMi) ? rawMi : 0
        const at = zonedToUtc(day.y, day.m, day.d, h, mi, tz)
        if (at.getTime() < from.getTime() || at.getTime() >= to.getTime()) continue
        if (m.stopped_at && at.getTime() > Date.parse(m.stopped_at)) continue
        if (now.getTime() - at.getTime() < MISSED_AFTER_HOURS * 3600e3) continue
        const key = `${m.id}|${dayKey}T${pad(h)}:${pad(mi)}`
        const answered = logs.some((l) => !l.additional_dose && !l.is_prn
          && (l.status === 'taken' || l.status === 'skipped')
          && (l.dose_key === key || (!l.dose_key && l.medication_id === m.id && Math.abs(Date.parse(l.scheduled_time) - at.getTime()) < 30 * 60000)))
        if (!answered) missed++
      }
    }
  }
  return missed
}
