/**
 * The admin portal's date and KPI arithmetic. Pure, so it can be tested and so
 * every screen rounds and compares the same way. A day is a calendar day in
 * Riyadh: two admins in different countries must read the same numbers.
 */
import { dayKeyIn } from '../meds/zone'

export const ADMIN_TZ = 'Asia/Riyadh'
export const MAX_RANGE_DAYS = 366

export interface DateRange { from: string; to: string }

/** Today's date (YYYY-MM-DD) on the portal's clock. */
export function todayInZone(now: Date = new Date(), timeZone: string = ADMIN_TZ): string {
  return dayKeyIn(now, timeZone)
}

const toUtc = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

export function addDays(day: string, days: number): string {
  return new Date(toUtc(day) + days * 86_400_000).toISOString().slice(0, 10)
}

/** The last `days` days, ending today. */
export function lastDays(days: number, today: string = todayInZone()): DateRange {
  return { from: addDays(today, 1 - days), to: today }
}

export function rangeDays({ from, to }: DateRange): number {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000) + 1
}

/** A range the database will accept: real dates, in order, a year at most, none in the future. */
export function isValidRange(range: DateRange, today: string = todayInZone()): boolean {
  const shape = /^\d{4}-\d{2}-\d{2}$/
  if (!shape.test(range.from) || !shape.test(range.to)) return false
  if (addDays(range.from, 0) !== range.from || addDays(range.to, 0) !== range.to) return false
  const days = rangeDays(range)
  return days >= 1 && days <= MAX_RANGE_DAYS && range.to <= today
}

export type DeltaKind = 'up' | 'down' | 'same' | 'new' | 'none'
export interface Delta { kind: DeltaKind; percent: number | null }

/**
 * Change against the period before. Nothing before and nothing now says nothing;
 * something from nothing is "new", because a percentage of zero is meaningless.
 */
export function delta(current: number, previous: number): Delta {
  if (previous === 0) return current === 0 ? { kind: 'none', percent: null } : { kind: 'new', percent: null }
  if (current === previous) return { kind: 'same', percent: 0 }
  const percent = Math.round((Math.abs(current - previous) / previous) * 100)
  return { kind: current > previous ? 'up' : 'down', percent }
}

/** A whole percentage, or null when there is nothing to divide by. */
export function share(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null
}

export type DurationParts = { unit: 'seconds' | 'minutes' | 'hours'; value: number }

/** A response time in the largest unit that reads naturally. */
export function durationParts(seconds: number): DurationParts {
  if (seconds < 90) return { unit: 'seconds', value: Math.round(seconds) }
  if (seconds < 5400) return { unit: 'minutes', value: Math.round(seconds / 60) }
  return { unit: 'hours', value: Math.round(seconds / 360) / 10 }
}

/** A round axis top at or above the largest value: 1, 2, 5, 10, 20, 50… */
export function niceMax(max: number): number {
  if (max <= 1) return 1
  const power = 10 ** Math.floor(Math.log10(max))
  const scaled = max / power
  const step = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10
  return step * power
}
