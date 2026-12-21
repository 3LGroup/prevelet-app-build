/**
 * Sleep details and workouts from the band (founder, 19 Dec 2026): last night's deep and light
 * sleep, times woken and the times the person fell asleep and woke up; and every exercise session
 * started on the band (its sport mode), shown under Activity. The band's own sleep quality grade is
 * left out until she decides on it.
 *
 * The VB10's software gives these (Veepoo's SDK, iOS and Android); the native module hands them over
 * as plain values with the band's local times ("2026-12-19 23:40" or "2026/12/19 23:40:12"). These
 * pure functions check every value against human ranges and turn the times into instants, so
 * nothing implausible is saved. No app imports: the tests run under node.
 */

/** What the native module sends for last night (all optional: a band sends what it has). */
export interface RawSleepNight {
  /** The day the night ended, 'YYYY-MM-DD' (phone's calendar). */
  date?: string
  totalMinutes?: number
  deepMinutes?: number
  lightMinutes?: number
  wakeCount?: number
  fellAsleep?: string
  wokeUp?: string
}

export interface SleepNight {
  night: string
  total_minutes: number
  deep_minutes: number | null
  light_minutes: number | null
  wake_count: number | null
  fell_asleep_at: string | null
  woke_up_at: string | null
}

/** One exercise session as the native module sends it. */
export interface RawWorkout {
  start?: string
  end?: string
  sport?: number
  /** seconds */
  duration?: number
  steps?: number
  /** metres (the iPhone SDK) */
  distance?: number
  /** kilometres (the Android SDK) */
  distanceKm?: number
  /** kcal */
  calories?: number
  avgHeartRate?: number
}

export interface Workout {
  started_at: string
  ended_at: string | null
  sport_code: number
  duration_seconds: number
  steps: number | null
  distance_m: number | null
  calories: number | null
  avg_heart_rate: number | null
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const within = (v: unknown, lo: number, hi: number): number | null => {
  const n = num(v)
  return n != null && n >= lo && n <= hi ? Math.round(n) : null
}

/**
 * A band's local date-time ("2026-12-19 23:40", "2026/12/19 23:40:12", or an ISO instant) as an
 * ISO instant, read in the phone's time zone (the band runs on the phone's clock). Null when unclear.
 */
export function bandTime(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const s = raw.trim()
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s) && s.includes('T')) {
    const t = Date.parse(s)
    return Number.isFinite(t) ? new Date(t).toISOString() : null
  }
  const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/)
  if (!m) return null
  const [y, mo, d, h, mi, se] = m.slice(1).map((x) => (x == null ? 0 : Number(x)))
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59 || y < 2020) return null
  const at = new Date(y, mo - 1, d, h, mi, se)
  if (at.getFullYear() !== y || at.getMonth() !== mo - 1 || at.getDate() !== d) return null
  return at.toISOString()
}

/** Last night with only plausible values, or null when there is no night to save. */
export function cleanSleepNight(raw: RawSleepNight | null | undefined, now = new Date()): SleepNight | null {
  if (!raw || typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date)) return null
  const total = within(raw.totalMinutes, 1, 1440)
  if (total == null) return null
  let deep = within(raw.deepMinutes, 0, total)
  let light = within(raw.lightMinutes, 0, total)
  // Deep and light together can't be more than the night (a few minutes of rounding allowed).
  if (deep != null && light != null && deep + light > total + 10) { deep = null; light = null }
  const fell = bandTime(raw.fellAsleep)
  const woke = bandTime(raw.wokeUp)
  const future = (iso: string | null) => iso != null && Date.parse(iso) > now.getTime() + 5 * 60_000
  const ordered = fell != null && woke != null ? Date.parse(fell) < Date.parse(woke) : true
  return {
    night: raw.date,
    total_minutes: total,
    deep_minutes: deep,
    light_minutes: light,
    wake_count: within(raw.wakeCount, 0, 100),
    fell_asleep_at: ordered && !future(fell) ? fell : null,
    woke_up_at: ordered && !future(woke) ? woke : null,
  }
}

/** One session with only plausible values, or null when it can't be placed in time. */
export function cleanWorkout(raw: RawWorkout | null | undefined, now = new Date()): Workout | null {
  if (!raw) return null
  const start = bandTime(raw.start)
  if (!start || Date.parse(start) > now.getTime() + 5 * 60_000) return null
  let end = bandTime(raw.end)
  if (end && Date.parse(end) <= Date.parse(start)) end = null
  const fromTimes = end ? Math.round((Date.parse(end) - Date.parse(start)) / 1000) : null
  const duration = within(raw.duration, 1, 86400) ?? within(fromTimes, 1, 86400)
  if (duration == null) return null
  return {
    started_at: start,
    ended_at: end,
    sport_code: within(raw.sport, 0, 1000) ?? 0,
    duration_seconds: duration,
    steps: within(raw.steps, 0, 200000),
    distance_m: within(raw.distance, 0, 500000) ?? within(num(raw.distanceKm) != null ? num(raw.distanceKm)! * 1000 : null, 0, 500000),
    calories: within(raw.calories, 0, 20000),
    avg_heart_rate: within(raw.avgHeartRate, 30, 220),
  }
}

export function cleanWorkouts(raw: unknown, now = new Date()): Workout[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: Workout[] = []
  for (const r of raw) {
    const w = cleanWorkout(r as RawWorkout, now)
    if (!w || seen.has(w.started_at)) continue
    seen.add(w.started_at)
    out.push(w)
  }
  return out.sort((a, b) => b.started_at.localeCompare(a.started_at))
}

/**
 * Veepoo's sport codes (the same numbering on iOS, VPDeviceRuningMode, and Android, ESportType):
 * the common ones get a name; any other code shows as "Workout".
 */
export const SPORT_KEYS: Record<number, string> = {
  1: 'outdoorRun', 2: 'outdoorWalk', 3: 'indoorRun', 4: 'indoorWalk', 5: 'hiking', 6: 'stepper',
  7: 'outdoorCycle', 8: 'indoorCycle', 9: 'elliptical', 10: 'rowingMachine', 11: 'mountaineering',
  12: 'swim', 13: 'sitUps', 14: 'ski', 15: 'jumpRope', 16: 'yoga', 17: 'tableTennis', 18: 'basketball',
  19: 'volleyball', 20: 'football', 21: 'badminton', 22: 'tennis', 23: 'climbStairs', 24: 'fitness',
}

/** The Ionicons name drawn beside each sport in the Workouts list; any other code is a general workout. */
export const SPORT_ICONS: Record<number, string> = {
  1: 'walk-outline', 2: 'walk-outline', 3: 'walk-outline', 4: 'walk-outline', 5: 'trail-sign-outline',
  6: 'fitness-outline', 7: 'bicycle-outline', 8: 'bicycle-outline', 9: 'fitness-outline', 10: 'fitness-outline',
  11: 'trail-sign-outline', 12: 'water-outline', 13: 'barbell-outline', 14: 'snow-outline', 15: 'fitness-outline',
  16: 'body-outline', 17: 'tennisball-outline', 18: 'basketball-outline', 19: 'fitness-outline',
  20: 'football-outline', 21: 'tennisball-outline', 22: 'tennisball-outline', 23: 'walk-outline', 24: 'barbell-outline',
}

export const sportIcon = (code: number): string => SPORT_ICONS[code] ?? 'stopwatch-outline'

/** The i18n key for a sport's name. */
export const sportKey = (code: number): string => `ind.sport_${SPORT_KEYS[code] ?? 'workout'}`
