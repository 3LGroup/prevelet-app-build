/**
 * Monitoring status and location freshness — pure, testable.
 *
 * File 03a / File 05 §9: never show "Stable" when data is stale or missing,
 * and never present an old reading or an old location as current.
 *
 *   unavailable  24 h or more without a reliable reading (or an open
 *                monitoring interruption) → "Monitoring unavailable"
 *   no_device    no bracelet has ever sent a reading → "No bracelet connected"
 *   not_current  a reading exists but is older than FRESH_HOURS →
 *                "Last updated <time>", never "Stable"
 *   review       something open needs a look → "Needs review"
 *   learning     fresh, but not enough history yet → "Still learning"
 *   stable       fresh, enough history, nothing open
 *
 * Status is always paired with a label and an icon by the UI (never colour alone).
 * Pure (no React Native, no i18n) so it runs under `node --test`; the
 * translated labels live in lib/monitoring-labels.ts.
 */
import { SAFETY } from '../constants/safety'

export type LocationKind = 'current' | 'last_known' | 'unavailable'
export type MonitoringStatus = 'stable' | 'learning' | 'review' | 'not_current' | 'unavailable' | 'no_device'

/** A reliable reading newer than this counts as current. */
export const FRESH_HOURS = 2
export const GAP_HOURS = 24
/** Distinct days with readings, in the last 14, before "Stable" may be said. */
export const MIN_BASELINE_DAYS = 3

export interface StatusInput {
  lastReliableAt: string | null | undefined
  openInterruption?: boolean
  /** caregiver-facing items still open (unacknowledged FYIs, urgent alerts) */
  openConcerns?: number
  /** distinct calendar days with a reliable reading in the last 14 days */
  baselineDays?: number
  now?: number
}

export function monitoringStatus(i: StatusInput): MonitoringStatus {
  const now = i.now ?? Date.now()
  if (!i.lastReliableAt) return i.openInterruption ? 'unavailable' : 'no_device'
  const ageH = (now - Date.parse(i.lastReliableAt)) / 3600_000
  if (i.openInterruption || !Number.isFinite(ageH) || ageH >= GAP_HOURS) return 'unavailable'
  if ((i.openConcerns ?? 0) > 0) return 'review'
  if (ageH > FRESH_HOURS) return 'not_current'
  if ((i.baselineDays ?? 0) < MIN_BASELINE_DAYS) return 'learning'
  return 'stable'
}

export const STATUS_KEY: Record<MonitoringStatus, string> = {
  stable: 'safety.statusStable',
  learning: 'safety.statusLearning',
  review: 'safety.statusReview',
  not_current: 'safety.statusNotCurrent',
  unavailable: 'safety.statusUnavailable',
  no_device: 'safety.statusNoDevice',
}

/** Maps onto the three muted functional colours + an icon (StatusIndicator). */
export const STATUS_TONE: Record<MonitoringStatus, 'normal' | 'elevated' | 'high' | 'neutral'> = {
  stable: 'normal',
  learning: 'neutral',
  review: 'elevated',
  not_current: 'neutral',
  unavailable: 'elevated',
  no_device: 'neutral',
}

export const STATUS_ICON: Record<MonitoringStatus, string> = {
  stable: 'checkmark-circle',
  learning: 'hourglass-outline',
  review: 'alert-circle',
  not_current: 'time-outline',
  unavailable: 'cloud-offline-outline',
  no_device: 'watch-outline',
}

/** Distinct local days with a timestamp in the list (for baselineDays). */
export function distinctDays(isos: (string | null | undefined)[]): number {
  return new Set(isos.filter(Boolean).map((x) => new Date(x as string).toDateString())).size
}

/** File 05 §8: "Current" only when fresh; else "Last known"; else unavailable. */
export function locationKind(
  lat: number | null | undefined, lng: number | null | undefined, atIso: string | null | undefined, now = Date.now(),
): LocationKind {
  if (lat == null || lng == null || !atIso || isNaN(Date.parse(atIso))) return 'unavailable'
  const ageMin = (now - Date.parse(atIso)) / 60_000
  return ageMin <= SAFETY.LOCATION_CURRENT_MAX_AGE_MIN ? 'current' : 'last_known'
}
