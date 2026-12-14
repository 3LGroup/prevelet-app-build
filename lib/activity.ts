/**
 * Activity (founder's concept video, 15 Nov 2026): today's steps against a daily
 * goal, and step trends by Day, Week and Month. Steps only: the bands send no
 * distance or active minutes yet, and her sheet says those wait for the device
 * data to be confirmed.
 *
 * Steps accumulate through a day, so the band's number at any moment is the day
 * so far. A day's total is its largest reading; a part of a day is the rise
 * since the part before. Pure, so it is tested without React.
 */

/**
 * No default goal (founder, 14 Dec 2026, Q9): steps are shown on their own until the person
 * (or a caregiver allowed to) sets one; nothing is assigned by age, condition or mobility.
 */
export const STEP_GOAL_MIN = 1000
export const STEP_GOAL_MAX = 20000
export const STEP_GOAL_STEP = 500

export type StepRange = 'Day' | 'Week' | 'Month'

/** One vitals_history bucket: its start and the largest step count in it. */
export interface StepRow { bucket: string; steps?: number | null }

export interface StepBar { start: Date; value: number }

export function dayKey(t: Date, tz: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(t).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}

function hourIn(t: Date, tz: string): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(t)) % 24
}

/** Clamp and round a goal to the slider's steps. */
export function clampGoal(n: number): number {
  const r = Math.round(n / STEP_GOAL_STEP) * STEP_GOAL_STEP
  return Math.min(STEP_GOAL_MAX, Math.max(STEP_GOAL_MIN, r))
}

/** Share of the goal reached, 0–1 (capped), and the whole percent for the ring. */
/** The saved goal, or null when none is set. */
export const goalOf = (g: number | null | undefined): number | null => (g != null && g > 0 ? g : null)

/** Progress toward a set goal; null when there is no goal (no progress shown, Q9). */
export function goalProgress(steps: number, goal: number | null | undefined): { share: number; pct: number } | null {
  const g = goalOf(goal)
  if (g == null) return null
  const share = Math.max(0, Math.min(1, steps / g))
  return { share, pct: Math.round(Math.max(0, steps) / g * 100) }
}

/** Where the goal slider starts when there is no goal yet: the recent daily average, not a goal. */
export const sliderStart = (average: number | null | undefined) => clampGoal(average && average > 0 ? average : STEP_GOAL_MIN)

/** Each local day's total: the largest count reported that day. */
export function dailyTotals(rows: StepRow[], tz: string): Map<string, { start: Date; value: number }> {
  const out = new Map<string, { start: Date; value: number }>()
  for (const r of rows) {
    const v = Number(r.steps ?? 0)
    if (!(v > 0)) continue
    const t = new Date(r.bucket)
    const k = dayKey(t, tz)
    const cur = out.get(k)
    if (!cur || v > cur.value) out.set(k, { start: cur?.start && cur.start < t ? cur.start : t, value: v })
    else if (t < cur.start) cur.start = t
  }
  return out
}

/**
 * Today in two-hour parts (12–2 AM … 10 PM–12 AM, up to now): the steps added in
 * each part. Rows are hour buckets from local midnight.
 */
export function dayBars(rows: StepRow[], now: Date, tz: string, midnight: Date): StepBar[] {
  const today = dayKey(now, tz)
  const maxByBlock = new Array(12).fill(0)
  for (const r of rows) {
    const t = new Date(r.bucket)
    if (dayKey(t, tz) !== today) continue
    const block = Math.floor(hourIn(t, tz) / 2)
    maxByBlock[block] = Math.max(maxByBlock[block], Number(r.steps ?? 0))
  }
  const lastBlock = Math.floor(hourIn(now, tz) / 2)
  const bars: StepBar[] = []
  let running = 0
  for (let b = 0; b <= lastBlock; b++) {
    const top = Math.max(running, maxByBlock[b])
    bars.push({ start: new Date(midnight.getTime() + b * 2 * 3600e3), value: top - running })
    running = top
  }
  return bars
}

/** The last `days` local days, oldest first, each its total (0 when nothing was recorded). */
export function dayTotalsBars(rows: StepRow[], now: Date, tz: string, days: number): StepBar[] {
  const totals = dailyTotals(rows, tz)
  const bars: StepBar[] = []
  for (let i = days - 1; i >= 0; i--) {
    const t = new Date(now.getTime() - i * 864e5)
    const hit = totals.get(dayKey(t, tz))
    bars.push({ start: t, value: hit?.value ?? 0 })
  }
  return bars
}

/** The last four weeks (seven-day blocks ending today), each its average steps per recorded day. */
export function weekAverageBars(rows: StepRow[], now: Date, tz: string): StepBar[] {
  const days = dayTotalsBars(rows, now, tz, 28)
  const bars: StepBar[] = []
  for (let w = 0; w < 4; w++) {
    const part = days.slice(w * 7, w * 7 + 7)
    const recorded = part.filter((d) => d.value > 0)
    bars.push({ start: part[0].start, value: recorded.length ? Math.round(recorded.reduce((a, d) => a + d.value, 0) / recorded.length) : 0 })
  }
  return bars
}

/** Average steps per recorded day over the last `days` days (null when nothing was recorded). */
export function averageDaily(rows: StepRow[], now: Date, tz: string, days: number): number | null {
  const recorded = dayTotalsBars(rows, now, tz, days).filter((d) => d.value > 0)
  return recorded.length ? Math.round(recorded.reduce((a, d) => a + d.value, 0) / recorded.length) : null
}

/** Today's steps so far (the largest count reported today). */
export function stepsToday(rows: StepRow[], now: Date, tz: string): number {
  return dailyTotals(rows, tz).get(dayKey(now, tz))?.value ?? 0
}


/** Local midnight of `daysAgo` days before `now`, in `tz` (two passes settle DST). */
export function localMidnight(now: Date, tz: string, daysAgo = 0): Date {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(now.getTime() - daysAgo * 864e5)).map((x) => [x.type, x.value]))
  const target = Date.UTC(+p.year, +p.month - 1, +p.day)
  let guess = target
  for (let i = 0; i < 2; i++) {
    const q = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(guess)).map((x) => [x.type, x.value]))
    guess += target - Date.UTC(+q.year, +q.month - 1, +q.day, +q.hour % 24, +q.minute)
  }
  return new Date(guess)
}
