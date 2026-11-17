/** The app-runtime formatter for lib/meds/format.ts (the translator + 12-hour times). */
import { t, fmtTime, fmtClock, fmtDate } from '../i18n'
import type { MedFmt } from './format'

export const medFmt: MedFmt = {
  t,
  time: (d) => fmtTime(d),
  clock: fmtClock,
  date: (d) => fmtDate(d, { day: 'numeric', month: 'short' }),
}
