/**
 * Workouts (founder's "Prevelet-Workout-Screens" PDF, 21 Dec 2026): the rules behind Start Workout,
 * the recording timer, Add Previous Workout and the saved list. Pure functions, no I/O, so they are
 * tested on their own (lib/workouts/__tests__/workouts.test.ts).
 *
 *   · Her nine types, each with its icon (page 2). "Other" asks for a name first.
 *   · One recording at a time; paused time doesn't count (pages 3-5).
 *   · Calories and heart rate come from the band only; "—" when there is none, never 0 (page 3).
 *   · A typed-in workout: duration from the time range, dates and times checked, overlaps flagged,
 *     labelled Manual, never a heart rate (page 7).
 *   · The list: newest first, a band copy of a session recorded in the app shown once (page 8).
 */
import { sportIcon, sportKey } from '../bands/sleepWorkouts'

export const WORKOUT_KINDS = [
  { key: 'walking', icon: 'footsteps-outline' },
  { key: 'running', icon: 'pulse-outline' },
  { key: 'strength', icon: 'barbell-outline' },
  { key: 'cycling', icon: 'bicycle-outline' },
  { key: 'yoga', icon: 'flower-outline' },
  { key: 'pilates', icon: 'body-outline' },
  { key: 'swimming', icon: 'water-outline' },
  { key: 'golf', icon: 'flag-outline' },
  { key: 'other', icon: 'add' },
] as const

export type WorkoutKind = (typeof WORKOUT_KINDS)[number]['key']
export type WorkoutSource = 'band' | 'app' | 'manual'

export const isWorkoutKind = (v: unknown): v is WorkoutKind =>
  typeof v === 'string' && WORKOUT_KINDS.some((k) => k.key === v)

export const kindIcon = (k: WorkoutKind): string => WORKOUT_KINDS.find((x) => x.key === k)?.icon ?? 'stopwatch-outline'
export const kindKey = (k: WorkoutKind): string => `ind.wk_${k}`

/** The longest custom name for "Other" (the database allows 60). */
export const CUSTOM_NAME_MAX = 40
/** Calories a person may type for one workout. */
export const MANUAL_KCAL_MAX = 5000
/** How far back a workout may be added. */
export const MANUAL_DAYS_BACK = 30
/** The longest workout (the database allows 24 h). */
export const MAX_WORKOUT_HOURS = 12

/** A row of band_workouts as the screens read it. */
export interface WorkoutRow {
  id?: string
  started_at: string
  ended_at?: string | null
  sport_code: number
  duration_seconds: number
  steps: number | null
  distance_m: number | null
  calories: number | null
  avg_heart_rate: number | null
  max_heart_rate?: number | null
  source?: WorkoutSource | null
  activity?: string | null
  custom_name?: string | null
}

export const WORKOUT_COLUMNS =
  'id, started_at, ended_at, sport_code, duration_seconds, steps, distance_m, calories, avg_heart_rate, max_heart_rate, source, activity, custom_name'

/** The words key and icon of a saved workout (band rows keep the band's sport names). */
export function workoutLabel(w: Pick<WorkoutRow, 'source' | 'activity' | 'custom_name' | 'sport_code'>): { key: string | null; name: string | null; icon: string } {
  if (w.source && w.source !== 'band' && isWorkoutKind(w.activity)) {
    const custom = w.activity === 'other' ? w.custom_name?.trim() || null : null
    return { key: custom ? null : kindKey(w.activity), name: custom, icon: kindIcon(w.activity) }
  }
  return { key: sportKey(w.sport_code), name: null, icon: sportIcon(w.sport_code) }
}

/**
 * Her label under each row: "Band" or "Manual" (page 8). A session recorded with the timer is
 * labelled Band when the band gave it a value; with nothing from the band it carries no label.
 */
export function sourceLabelKey(w: Pick<WorkoutRow, 'source' | 'calories' | 'avg_heart_rate' | 'max_heart_rate'>): string | null {
  if (w.source === 'manual') return 'ind.wkManual'
  if (w.source === 'app') return w.calories != null || w.avg_heart_rate != null || w.max_heart_rate != null ? 'ind.wkBand' : null
  return 'ind.wkBand'
}

const endOf = (w: WorkoutRow): number => {
  const start = Date.parse(w.started_at)
  const end = w.ended_at ? Date.parse(w.ended_at) : NaN
  return Number.isFinite(end) && end > start ? end : start + w.duration_seconds * 1000
}

/** Whether two time ranges share any time. */
export const rangesOverlap = (a0: number, a1: number, b0: number, b1: number): boolean => a0 < b1 && b0 < a1

/**
 * Newest first, and a band session that is the same workout as one recorded in the app (or typed
 * in) shown once: the person's own entry wins (her note on page 8: "merge synced band duplicates").
 * A band session counts as the same when at least half of the shorter one overlaps.
 */
export function mergeWorkouts(rows: WorkoutRow[]): WorkoutRow[] {
  const own = rows.filter((r) => r.source === 'app' || r.source === 'manual')
  const kept = rows.filter((r) => {
    if (r.source === 'app' || r.source === 'manual') return true
    const b0 = Date.parse(r.started_at), b1 = endOf(r)
    return !own.some((o) => {
      const o0 = Date.parse(o.started_at), o1 = endOf(o)
      const shared = Math.min(b1, o1) - Math.max(b0, o0)
      return shared > 0 && shared >= 0.5 * Math.min(b1 - b0, o1 - o0)
    })
  })
  return kept.sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
}

// ── The recording ───────────────────────────────────────────────────────────

/** The one recording on this phone (stores/workoutStore.ts keeps it across restarts). */
export interface ActiveWorkout {
  patientId: string
  kind: WorkoutKind
  customName: string | null
  /** When Start was tapped (ISO). */
  startedAt: string
  /** Active time banked before the current run, in ms. */
  bankedMs: number
  /** When the current run began (ISO); null while paused. */
  runningSince: string | null
  /** When it was last paused (ISO): the end time if it is finished now. */
  pausedAt: string | null
}

export function startWorkout(patientId: string, kind: WorkoutKind, customName: string | null, now = new Date()): ActiveWorkout {
  const at = now.toISOString()
  return { patientId, kind, customName: kind === 'other' ? (customName?.trim() || null) : null, startedAt: at, bankedMs: 0, runningSince: at, pausedAt: null }
}

/** Active seconds so far: paused time doesn't count. */
export function elapsedSeconds(w: ActiveWorkout, now = new Date()): number {
  const run = w.runningSince ? Math.max(0, now.getTime() - Date.parse(w.runningSince)) : 0
  return Math.floor((w.bankedMs + run) / 1000)
}

export function pauseWorkout(w: ActiveWorkout, now = new Date()): ActiveWorkout {
  if (!w.runningSince) return w
  return { ...w, bankedMs: w.bankedMs + Math.max(0, now.getTime() - Date.parse(w.runningSince)), runningSince: null, pausedAt: now.toISOString() }
}

export function resumeWorkout(w: ActiveWorkout, now = new Date()): ActiveWorkout {
  if (w.runningSince) return w
  return { ...w, runningSince: now.toISOString() }
}

/** "00:32:18" (Western digits, never mirrored). */
export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`
}

/** Whole minutes for the list and summary, at least 1. */
export const wholeMinutes = (seconds: number): number => Math.max(1, Math.round(seconds / 60))

// ── Band values during a recording ──────────────────────────────────────────

/** A band reading as the recording reads it (bracelet_readings). */
export interface BandSample {
  timestamp: string
  heart_rate: number | null
  calories: number | null
}

/**
 * What the band recorded between two moments: the calories it counted (the rise in its running
 * total for the day) and the average, highest and latest heart rate. Null for anything it didn't
 * send: the screens show "—", never 0. The day's running total restarts at midnight, so a fall
 * in it gives no calories rather than a wrong number.
 */
export function bandDuring(samples: BandSample[], from: Date, to: Date): {
  calories: number | null; avgHeart: number | null; maxHeart: number | null; lastHeart: number | null
} {
  const inside = samples
    .filter((s) => { const t = Date.parse(s.timestamp); return t >= from.getTime() && t <= to.getTime() })
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
  const hr = inside.map((s) => s.heart_rate).filter((v): v is number => typeof v === 'number' && v >= 30 && v <= 250)
  const before = samples
    .filter((s) => Date.parse(s.timestamp) < from.getTime() && typeof s.calories === 'number')
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0]
  const kcal = inside.filter((s) => typeof s.calories === 'number')
  const first = before ?? kcal[0]
  const last = kcal[kcal.length - 1]
  let calories: number | null = null
  if (first && last && first !== last) {
    const d = (last.calories as number) - (first.calories as number)
    calories = d >= 0 && d <= 20000 ? Math.round(d) : null
  }
  return {
    calories,
    avgHeart: hr.length ? Math.round(hr.reduce((a, b) => a + b, 0) / hr.length) : null,
    maxHeart: hr.length ? Math.max(...hr) : null,
    lastHeart: hr.length ? hr[hr.length - 1] : null,
  }
}

// ── Add Previous Workout ────────────────────────────────────────────────────

export type ManualError = 'endBeforeStart' | 'future' | 'tooOld' | 'tooLong' | 'kcal' | 'name'

/** The checks on page 7; null when it can be saved. */
export function checkManual(input: {
  kind: WorkoutKind; customName: string; start: Date; end: Date; kcal: string
}, now = new Date()): ManualError | null {
  if (input.kind === 'other' && !input.customName.trim()) return 'name'
  if (input.end.getTime() <= input.start.getTime()) return 'endBeforeStart'
  if (input.end.getTime() > now.getTime() + 60_000) return 'future'
  if (now.getTime() - input.start.getTime() > MANUAL_DAYS_BACK * 86400e3) return 'tooOld'
  if (input.end.getTime() - input.start.getTime() > MAX_WORKOUT_HOURS * 3600e3) return 'tooLong'
  const k = input.kcal.trim()
  if (k && (!/^\d{1,5}$/.test(k) || Number(k) > MANUAL_KCAL_MAX)) return 'kcal'
  return null
}

/** The saved workouts a new one would overlap (page 7: "flag overlaps"). */
export function overlapping(rows: WorkoutRow[], start: Date, end: Date): WorkoutRow[] {
  return rows.filter((r) => rangesOverlap(start.getTime(), end.getTime(), Date.parse(r.started_at), endOf(r)))
}
