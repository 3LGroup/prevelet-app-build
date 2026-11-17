/**
 * Weekly Progress (founder's UI handoff, 15 Nov 2026, Weekly Insights): how many
 * days of this week, Sunday to Saturday in the person's own time zone, have
 * reliable band readings. Shown as the n/7 ring on Home.
 *
 * A day counts when the band recorded anything reliable that day: heart rate,
 * blood pressure, oxygen, temperature, sleep or steps. Glucose comes from a
 * meter, not the band, so it doesn't count. This is data sufficiency, not a
 * health score: 7/7 means the week has enough data for its summary.
 *
 * Pure functions, no I/O; the rows come from the server's vitals_history
 * (reliable readings only, one row per hour bucket).
 */

export const DEFAULT_ZONE = 'Asia/Riyadh'

/** The parts of an instant as a wall clock in `tz`. */
function wall(t: Date, tz: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short',
  }).formatToParts(t)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return {
    y: Number(get('year')), m: Number(get('month')), d: Number(get('day')),
    h: Number(get('hour')) % 24, min: Number(get('minute')), s: Number(get('second')),
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')),
  }
}

/** A zone that Intl doesn't know falls back to Riyadh rather than throwing. */
export function safeZone(tz?: string | null): string {
  if (!tz) return DEFAULT_ZONE
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz } catch { return DEFAULT_ZONE }
}

/** "YYYY-MM-DD" of an instant in `tz`. */
export function localDate(t: Date, tz: string): string {
  const w = wall(t, tz)
  return `${w.y}-${String(w.m).padStart(2, '0')}-${String(w.d).padStart(2, '0')}`
}

/** The instant of local midnight on the calendar date y-m-d in `tz`. */
function zonedMidnight(y: number, m: number, d: number, tz: string): Date {
  const target = Date.UTC(y, m - 1, d)
  let guess = target
  // Two passes settle the zone offset, including across a DST change.
  for (let i = 0; i < 2; i++) {
    const w = wall(new Date(guess), tz)
    const asUtc = Date.UTC(w.y, w.m - 1, w.d, w.h, w.min, w.s)
    guess += target - asUtc
  }
  return new Date(guess)
}

/** Sunday 00:00 of the week containing `now`, in `tz`. */
export function weekStart(now: Date, tz: string): Date {
  const w = wall(now, tz)
  const sunday = new Date(Date.UTC(w.y, w.m - 1, w.d - w.weekday))
  return zonedMidnight(sunday.getUTCFullYear(), sunday.getUTCMonth() + 1, sunday.getUTCDate(), tz)
}

export interface WeeklyRow {
  bucket: string
  heart_rate?: number | null
  systolic?: number | null
  diastolic?: number | null
  spo2?: number | null
  temperature?: number | null
  sleep_minutes?: number | null
  steps?: number | null
}

const hasBandValue = (r: WeeklyRow) =>
  [r.heart_rate, r.systolic, r.spo2, r.temperature, r.sleep_minutes, r.steps].some((v) => v != null && v > 0)

/** Days of this week (0–7) with reliable band readings, from Sunday to `now`. */
export function completedDays(rows: WeeklyRow[], now: Date, tz: string): number {
  const start = weekStart(now, tz).getTime()
  const days = new Set<string>()
  for (const r of rows) {
    const t = Date.parse(r.bucket)
    if (!Number.isFinite(t) || t < start || t > now.getTime()) continue
    if (hasBandValue(r)) days.add(localDate(new Date(t), tz))
  }
  return Math.min(7, days.size)
}

// ─── Weekly summary (Insights) ──────────────────────────────────────────────
// Founder's rule (15 Nov 2026): "Current week averages withheld until 7/7;
// previously completed weeks viewable", shown as "informational trends only".

export interface WeekAverages {
  hr: number | null
  sys: number | null
  dia: number | null
  spo2: number | null
  /** Minutes per night, averaged over the nights recorded. */
  sleep: number | null
  /** Steps per day, averaged over the days recorded. */
  steps: number | null
}

export interface WeekStats {
  /** Sunday 00:00 of the week, in the person's zone. */
  start: Date
  /** Saturday's date (the last day of the week), for labels. */
  end: Date
  days: number
  complete: boolean
  avg: WeekAverages
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const val = (v: number | null | undefined) => (v != null && v > 0 ? Number(v) : null)

/**
 * This week and the `count - 1` weeks before it (index 0 is this week), from
 * vitals_history hour buckets. Heart rate, blood pressure and oxygen average
 * the hours recorded; sleep and steps take each day's largest value (they
 * accumulate through a day) and average the days recorded.
 */
export function weekSummaries(rows: WeeklyRow[], now: Date, tz: string, count = 5): WeekStats[] {
  const starts: Date[] = [weekStart(now, tz)]
  for (let i = 1; i < count; i++) starts.push(weekStart(new Date(starts[i - 1].getTime() - 1), tz))

  return starts.map((start, i) => {
    const from = start.getTime()
    const to = i === 0 ? now.getTime() + 1 : starts[i - 1].getTime()
    const inWeek = rows.filter((r) => { const t = Date.parse(r.bucket); return t >= from && t < to })
    const days = new Set<string>()
    const sleepByDay = new Map<string, number>()
    const stepsByDay = new Map<string, number>()
    const hr: number[] = [], sys: number[] = [], dia: number[] = [], spo2: number[] = []
    for (const r of inWeek) {
      const day = localDate(new Date(r.bucket), tz)
      if (hasBandValue(r)) days.add(day)
      const h = val(r.heart_rate); if (h != null) hr.push(h)
      const s = val(r.systolic); if (s != null) sys.push(s)
      const d = val(r.diastolic); if (d != null) dia.push(d)
      const o = val(r.spo2); if (o != null) spo2.push(o)
      const sl = val(r.sleep_minutes); if (sl != null) sleepByDay.set(day, Math.max(sleepByDay.get(day) ?? 0, sl))
      const st = val(r.steps); if (st != null) stepsByDay.set(day, Math.max(stepsByDay.get(day) ?? 0, st))
    }
    const n = Math.min(7, days.size)
    return {
      start,
      end: new Date(start.getTime() + 6.5 * 864e5),
      days: n,
      complete: n === 7,
      avg: {
        hr: mean(hr), sys: mean(sys), dia: mean(dia), spo2: mean(spo2),
        sleep: mean([...sleepByDay.values()]), steps: mean([...stepsByDay.values()]),
      },
    }
  })
}

export type Change = 'increased' | 'decreased' | 'unchanged'

/** This week against the week before, at the precision shown on screen.
 *  A direction only, never a judgement (informational trends only). */
export function compareWeeks(now: number | null, before: number | null, decimals = 0): Change | null {
  if (now == null || before == null) return null
  const f = 10 ** decimals
  const a = Math.round(now * f), b = Math.round(before * f)
  return a > b ? 'increased' : a < b ? 'decreased' : 'unchanged'
}
