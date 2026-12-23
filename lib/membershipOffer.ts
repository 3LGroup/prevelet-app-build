/**
 * The renewal price and the dates around the free year. Plain TypeScript (no app imports), so the
 * node tests can load it. The price lives on the server (membership_settings, read through
 * membership_offer()), so it changes without an app update; null means "not decided yet".
 */
export interface MembershipOffer {
  currency: string
  yearly: number | null
  monthly: number | null
  is_test: boolean
}

const DAY = 864e5

/** Days before the end when the reminders go out (care-scheduler, ENDING_DAYS). */
export const FIRST_REMINDER_DAYS = 30

const price = (v: unknown): number | null => {
  const n = Number(v)
  return v != null && Number.isFinite(n) && n > 0 ? n : null
}

/** The server's answer, or null when it isn't one. Without a clear flag, a price counts as a test price. */
export function parseOffer(raw: unknown): MembershipOffer | null {
  const r = raw as Record<string, unknown> | null
  if (!r || typeof r !== 'object' || typeof r.currency !== 'string') return null
  return { currency: r.currency, yearly: price(r.yearly), monthly: price(r.monthly), is_test: r.is_test !== false }
}

/** "SAR 900" / "900 ريال": Western digits in both languages. */
export function formatPrice(amount: number, currency: string, arabic: boolean): string {
  const n = amount.toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (!arabic) return `${currency} ${n}`
  return `${n} ${currency === 'SAR' ? 'ريال' : currency}`
}

/** Whole days left, counting today's part day; never below 0, or above the year itself when the
 *  phone's clock is a little behind the server's. */
export function daysLeft(startedAt: string, expiresAt: string, now = Date.now()): number {
  const end = Date.parse(expiresAt)
  const year = Math.round((end - Date.parse(startedAt)) / DAY)
  return Math.min(year, Math.max(0, Math.ceil((end - now) / DAY)))
}

/** How much of the year is left, 0 to 1. */
export function yearLeft(startedAt: string, expiresAt: string, now = Date.now()): number {
  const total = Date.parse(expiresAt) - Date.parse(startedAt)
  return total > 0 ? Math.min(1, Math.max(0, (Date.parse(expiresAt) - now) / total)) : 0
}

export const firstReminder = (expiresAt: string): string =>
  new Date(Date.parse(expiresAt) - FIRST_REMINDER_DAYS * DAY).toISOString()
