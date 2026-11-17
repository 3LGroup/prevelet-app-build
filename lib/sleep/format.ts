/** "6 h 11 min" / "9 h" (Arabic: "6 س 11 د" / "9 س"). */
import { t } from '../i18n'
import { splitMinutes } from './cycles'

export function fmtSleep(minutes: number): string {
  const { h, m } = splitMinutes(minutes)
  return m ? t('ind.sleepValue', { h, m }) : t('ind.sleepHoursOnly', { h })
}
