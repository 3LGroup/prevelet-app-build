import { fmtDate } from '../i18n'

/** "December 2026" / its Arabic month, from a review's calendar month 'YYYY-MM' (Gregorian, Western digits). */
export const reviewMonth = (period: string) => fmtDate(new Date(`${period}-15T12:00:00Z`), { month: 'long', year: 'numeric' })
