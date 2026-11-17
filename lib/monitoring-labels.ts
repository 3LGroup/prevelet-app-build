/** Translated text for lib/monitoring-status.ts (kept apart so that file stays pure). */
import { t, fmtTime, fmtDateTime } from './i18n'
import { STATUS_KEY, locationKind, type MonitoringStatus, type LocationKind } from './monitoring-status'

export function statusLabel(s: MonitoringStatus): string {
  return t(STATUS_KEY[s])
}

const when = (iso: string, now: number) =>
  new Date(now).toDateString() === new Date(iso).toDateString() ? fmtTime(iso) : fmtDateTime(iso)

/** "Last updated 9:41 AM" today, with the date when older. */
export function lastUpdatedText(iso: string | null | undefined, now = Date.now()): string | null {
  if (!iso || isNaN(Date.parse(iso))) return null
  return t('safety.lastUpdated', { time: when(iso, now) })
}

/** "Current location" / "Last known location · 9:41 AM" / "Location unavailable." */
export function locationLabel(
  lat: number | null | undefined, lng: number | null | undefined, atIso: string | null | undefined, now = Date.now(),
): { kind: LocationKind; text: string } {
  const kind = locationKind(lat, lng, atIso, now)
  if (kind === 'unavailable') return { kind, text: t('safety.locationUnavailable') }
  if (kind === 'current') return { kind, text: t('safety.locationCurrent') }
  return { kind, text: t('safety.locationLastKnown', { time: when(atIso as string, now) }) }
}
