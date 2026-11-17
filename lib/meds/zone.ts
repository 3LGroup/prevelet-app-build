/**
 * Wall-clock time in a named time zone (pure, Intl only).
 *
 * A dose is "08:00 on the patient's calendar day", wherever the person
 * looking at it is. The patient's phone, a caregiver abroad and the server
 * scheduler must all turn that into the same instant and the same dose key,
 * so every dose computation takes the patient's IANA zone
 * (patients.timezone). With no zone the device's own is used — the patient's
 * phone, where they are the same.
 */

export interface WallParts { y: number; m: number; d: number; h: number; mi: number }

const formatters = new Map<string, Intl.DateTimeFormat>()
function fmt(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    })
    formatters.set(tz, f)
  }
  return f
}

/** Is this a zone Intl understands? (A bad value falls back to the device zone.) */
export function validZone(tz: string | null | undefined): string | undefined {
  if (!tz) return undefined
  try { fmt(tz); return tz } catch { return undefined }
}

/** Calendar parts of an instant, in `tz` (device zone when undefined). */
export function partsIn(at: Date, tz?: string): WallParts {
  if (!tz) return { y: at.getFullYear(), m: at.getMonth() + 1, d: at.getDate(), h: at.getHours(), mi: at.getMinutes() }
  const p = Object.fromEntries(fmt(tz).formatToParts(at).map((x) => [x.type, x.value]))
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute }
}

/** The instant of a wall-clock time in `tz` (device zone when undefined). */
export function wallToDate(y: number, m: number, d: number, h: number, mi: number, tz?: string): Date {
  if (!tz) return new Date(y, m - 1, d, h, mi, 0, 0)
  const guess = Date.UTC(y, m - 1, d, h, mi)
  // Two passes settle the offset, including across a DST change.
  let t = guess
  for (let i = 0; i < 2; i++) {
    const p = partsIn(new Date(t), tz)
    t += guess - Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi)
  }
  return new Date(t)
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 'YYYY-MM-DD' of an instant in `tz`. */
export function dayKeyIn(at: Date, tz?: string): string {
  const p = partsIn(at, tz)
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`
}

/** Midnight that starts the calendar day of `at` in `tz`. */
export function startOfDayIn(at: Date, tz?: string): Date {
  const p = partsIn(at, tz)
  return wallToDate(p.y, p.m, p.d, 0, 0, tz)
}

/** The same wall-clock day `n` days later (calendar arithmetic, not 24 h steps). */
export function addDaysIn(at: Date, n: number, tz?: string): Date {
  const p = partsIn(at, tz)
  const base = new Date(Date.UTC(p.y, p.m - 1, p.d + n))
  return wallToDate(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), 12, 0, tz)
}
