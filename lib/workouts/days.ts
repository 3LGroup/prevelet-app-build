/** "Today", "Yesterday" or the date, for a workout's day (the phone's own calendar). */
import { t, fmtDate } from '../i18n'

const day0 = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()

export function dayLabel(d: Date, now = new Date()): string {
  const diff = Math.round((day0(d) - day0(now)) / 864e5)
  if (diff === 0) return t('common.today')
  if (diff === -1) return t('common.yesterday')
  return fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })
}

