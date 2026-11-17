/**
 * Calendar helpers shared by reminders, check-ins and medications.
 *
 * Store instants (timestamptz) plus the person's local time zone; reason about
 * "today", due dates and repeats in LOCAL calendar days.
 */

/** 'YYYY-MM-DD' for the local calendar day of `d`. */
export function localDateKey(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Local midnight at the start of `d`'s day. */
export function startOfDay(d: Date = new Date()): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

/** Add calendar months, clamping to the last day (31 Jan + 1 month → 28/29 Feb). */
export function addMonths(d: Date, n: number): Date {
  const x = new Date(d)
  const day = x.getDate()
  x.setDate(1)
  x.setMonth(x.getMonth() + n)
  const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()
  x.setDate(Math.min(day, last))
  return x
}

/** A 'YYYY-MM-DD' key read back as a local date (not UTC midnight). */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

/** The device's IANA time zone, e.g. 'Asia/Riyadh'. */
export function deviceTimeZone(): string | null {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null } catch { return null }
}

const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/**
 * The physician report's date format, always English: "10 October 2026".
 * Independent of the app language and of Intl support on the device.
 */
export function fmtReportDate(d: Date | string): string {
  const x = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? parseDateKey(d) : new Date(d)
  return `${x.getDate()} ${EN_MONTHS[x.getMonth()]} ${x.getFullYear()}`
}

/** "10 October 2026, 2:05 PM" — English, for the physician report. */
export function fmtReportDateTime(d: Date | string): string {
  const x = new Date(d)
  let h = x.getHours()
  const ampm = h >= 12 ? 'PM' : 'AM'
  h = h % 12 || 12
  return `${fmtReportDate(x)}, ${h}:${String(x.getMinutes()).padStart(2, '0')} ${ampm}`
}

/** Whole years between a date of birth and `at`. */
export function ageFrom(dob: string | null | undefined, at: Date = new Date()): number | null {
  if (!dob) return null
  const b = parseDateKey(dob.slice(0, 10))
  let age = at.getFullYear() - b.getFullYear()
  const m = at.getMonth() - b.getMonth()
  if (m < 0 || (m === 0 && at.getDate() < b.getDate())) age--
  return age >= 0 && age < 130 ? age : null
}
