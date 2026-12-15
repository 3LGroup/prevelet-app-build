import { startOfDayIn } from './meds/zone'

/**
 * When a wearable reading on Home turns grey (founder, 14 Dec 2026, Q7): display only, never an
 * alert. Initial limits per sensor, to be confirmed or adjusted after testing the Wonlex band's
 * real measurement and sync frequency, so each one is configured here, on its own:
 *   heart rate 1 h, estimated BP 4 h, SpO₂ 2 h, skin temperature 2 h, HRV 24 h (sleep-based).
 * Age is counted from the measurement time (the reading's own timestamp), not when the server
 * received it. Grey means outdated only; no reading at all is "—". The 24-hour no-readings
 * notification is separate and unchanged.
 */
export const FRESHNESS_HOURS = {
  heart_rate: 1,
  blood_pressure: 4,
  spo2: 2,
  temperature: 2,
  hrv: 24,
} as const

export type FreshnessSensor = keyof typeof FRESHNESS_HOURS

/** True when a reading measured at `measuredAt` is older than its sensor's limit. */
export function isOutdated(sensor: FreshnessSensor, measuredAt: string | null | undefined, now: Date = new Date()): boolean {
  if (!measuredAt) return false
  const t = Date.parse(measuredAt)
  if (!Number.isFinite(t)) return false
  return now.getTime() - t > FRESHNESS_HOURS[sensor] * 3_600_000
}

/**
 * Daily totals show only for the day they belong to (founder, 14 Dec 2026: "why do we have
 * different days under each vital?"): steps count from midnight today, and sleep is last night's,
 * a sleep record from noon yesterday on. Anything older is "—", never shown as if current.
 * Days are the person's own (their IANA zone), like the dose schedule.
 */
export function todayStart(now: Date = new Date(), tz?: string): Date {
  return startOfDayIn(now, tz)
}

export function lastNightStart(now: Date = new Date(), tz?: string): Date {
  return new Date(startOfDayIn(now, tz).getTime() - 12 * 3_600_000)
}

/** Last night's sleep: the newest record from that night, or null ("No Sleep Data Available"). */
export function lastNightSleep(
  rows: { at: string; minutes: number | null | undefined }[], now: Date = new Date(), tz?: string,
): { minutes: number; at: string } | null {
  const from = lastNightStart(now, tz).getTime()
  const r = rows.filter((x) => Number(x.minutes ?? 0) > 0 && Date.parse(x.at) >= from)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0]
  return r ? { minutes: Number(r.minutes), at: r.at } : null
}
