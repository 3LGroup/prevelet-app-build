import { parseDateKey } from '../../lib/dates'
import { fmtDate } from '../../lib/i18n'

/** A due date key as "9 November" — with the year only when it isn't this year. */
export function fmtDueDate(key: string, now: Date = new Date()): string {
  const d = parseDateKey(key.slice(0, 10))
  return fmtDate(d, d.getFullYear() === now.getFullYear()
    ? { day: 'numeric', month: 'long' }
    : { day: 'numeric', month: 'long', year: 'numeric' })
}
