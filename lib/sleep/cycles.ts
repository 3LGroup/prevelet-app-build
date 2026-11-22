/**
 * Sleep planner maths (Sleep screen, 17 Nov 2026): sleep counted in 90-minute
 * cycles, plus about 15 minutes to fall asleep. These are suggestions, not
 * advice: sleep needs differ from person to person, and the screen says so.
 *
 * Times are the phone's own clock: the alarm rings on this phone.
 */
export const CYCLE_MIN = 90
export const FALL_ASLEEP_MIN = 15
/** Six, five and four cycles: 9, 7½ and 6 hours of sleep. */
export const CYCLE_CHOICES = [6, 5, 4] as const

export interface SleepSuggestion {
  /** Bedtime (for a wake-up time) or wake-up time (for a bedtime). */
  at: Date
  cycles: number
  /** Minutes asleep, not counting the time to fall asleep. */
  sleepMinutes: number
}

const MIN = 60_000
const toMinute = (d: Date) => new Date(Math.floor(d.getTime() / MIN) * MIN)

/** When to go to bed to wake at `wake`: earliest first. */
export function bedtimesFor(wake: Date): SleepSuggestion[] {
  const w = toMinute(wake)
  return CYCLE_CHOICES.map((cycles) => ({
    at: new Date(w.getTime() - (cycles * CYCLE_MIN + FALL_ASLEEP_MIN) * MIN),
    cycles,
    sleepMinutes: cycles * CYCLE_MIN,
  })).sort((a, b) => a.at.getTime() - b.at.getTime())
}

/** When to wake after going to bed at `bed` (usually now): earliest first. */
export function wakeTimesFrom(bed: Date): SleepSuggestion[] {
  const b = toMinute(bed)
  return CYCLE_CHOICES.map((cycles) => ({
    at: new Date(b.getTime() + (cycles * CYCLE_MIN + FALL_ASLEEP_MIN) * MIN),
    cycles,
    sleepMinutes: cycles * CYCLE_MIN,
  })).sort((a, b2) => a.at.getTime() - b2.at.getTime())
}

/** The next time the clock shows hour:minute (today if still ahead, else tomorrow). */
export function nextAt(hour: number, minute: number, now: Date): Date {
  const d = new Date(now)
  d.setHours(hour, minute, 0, 0)
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1)
  return d
}

/** "9 h", "7 h 30 min": hours and minutes of a duration. */
export function splitMinutes(total: number): { h: number; m: number } {
  const t = Math.max(0, Math.round(total))
  return { h: Math.floor(t / 60), m: t % 60 }
}

export interface SleepRow { bucket: string; sleep_minutes?: number | null }

/**
 * Sleep recorded on each of the last `days` local days (oldest first): the
 * largest total the band reported that day, 0 when nothing was recorded.
 */
export function nightlySleep(rows: SleepRow[], now: Date, days: number, dayKey: (d: Date) => string): { start: Date; value: number }[] {
  const best = new Map<string, number>()
  for (const r of rows) {
    const v = Number(r.sleep_minutes ?? 0)
    if (!(v > 0)) continue
    const k = dayKey(new Date(r.bucket))
    best.set(k, Math.max(best.get(k) ?? 0, v))
  }
  const out: { start: Date; value: number }[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 864e5)
    out.push({ start: d, value: best.get(dayKey(d)) ?? 0 })
  }
  return out
}

/** Average minutes over the nights that have a recording (null when none). */
export function averageSleep(nights: { value: number }[]): number | null {
  const rec = nights.filter((n) => n.value > 0)
  return rec.length ? Math.round(rec.reduce((a, n) => a + n.value, 0) / rec.length) : null
}

/** "22:30" → { h: 22, m: 30 }; anything else → null. */
export function parseHHMM(v: string | null | undefined): { h: number; m: number } | null {
  const x = /^(\d{1,2}):(\d{2})$/.exec(v ?? '')
  if (!x) return null
  const h = Number(x[1]), m = Number(x[2])
  return h < 24 && m < 60 ? { h, m } : null
}
export const toHHMM = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`

/** Minutes in bed from bedtime to wake-up time, across midnight (22:30 → 06:30 = 480). */
export function timeInBed(bed: { h: number; m: number }, wake: { h: number; m: number }): number {
  const b = bed.h * 60 + bed.m
  const w = wake.h * 60 + wake.m
  return ((w - b) % 1440 + 1440) % 1440
}

/**
 * Sleep Trends "Month" (founder's 15 Nov video): the last four weeks, each the
 * average of its nights with a recording (0 when none), oldest first.
 */
export function sleepWeekBars(rows: SleepRow[], now: Date, dayKey: (d: Date) => string): { start: Date; value: number }[] {
  const nights = nightlySleep(rows, now, 28, dayKey)
  const out: { start: Date; value: number }[] = []
  for (let w = 0; w < 4; w++) {
    const part = nights.slice(w * 7, w * 7 + 7)
    out.push({ start: part[0].start, value: averageSleep(part) ?? 0 })
  }
  return out
}
