/** How the portal prints its values. Dates and times are always Riyadh's, so screens and exports agree. */
import { fmtDate, fmtDateTime, fmtTime, t } from '../i18n'
import { ADMIN_TZ, delta, durationParts } from './kpi'

/** A YYYY-MM-DD day. Noon UTC is the same calendar day everywhere that matters. */
export const fmtDay = (day: string) => fmtDate(`${day}T12:00:00Z`, { day: 'numeric', month: 'short', timeZone: 'UTC' })

export const fmtWhen = (iso: string | null | undefined) =>
  iso ? fmtDateTime(iso, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: ADMIN_TZ }) : t('adm.never')

export const fmtJoined = (iso: string | null | undefined) =>
  iso ? fmtDate(iso, { day: 'numeric', month: 'short', year: 'numeric', timeZone: ADMIN_TZ }) : t('adm.never')

export const fmtClock = (date: Date) => fmtTime(date)

export const fmtDuration = (seconds: number | null | undefined) => {
  if (seconds === null || seconds === undefined) return t('adm.notAvailable')
  const { unit, value } = durationParts(seconds)
  return t(`adm.${unit}`, { value })
}

export function deltaLabel(current: number, previous: number) {
  const change = delta(current, previous)
  switch (change.kind) {
    case 'up': return { kind: change.kind, text: t('adm.deltaUp', { percent: change.percent ?? 0 }) }
    case 'down': return { kind: change.kind, text: t('adm.deltaDown', { percent: change.percent ?? 0 }) }
    case 'same': return { kind: change.kind, text: t('adm.deltaSame') }
    case 'new': return { kind: change.kind, text: t('adm.deltaNew') }
    default: return { kind: change.kind, text: t('adm.deltaNone') }
  }
}
