/**
 * Phone verification at sign-up (Nov 2026 item 2), by SMS code through Taqnyat.
 *
 * Built and OFF: PHONE_VERIFY_ENABLED stays false until the office server sends
 * codes (the Send SMS hook, a Taqnyat account with an approved sender name and
 * token) and the founder has approved the wording. People keep signing in with
 * email; the phone is confirmed with updateUser({ phone }) and verifyOtp(type
 * 'phone_change'). Pure helpers only, so the rules are tested without the app.
 */

export const PHONE_VERIFY_ENABLED = false

/** Seconds before another code may be asked for (matches the server's resend gap). */
export const RESEND_SECONDS = 60
export const CODE_LENGTH = 6
/** Wrong codes before the screen asks for a new one. */
export const MAX_WRONG_CODES = 5

const EASTERN = '٠١٢٣٤٥٦٧٨٩'
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹'

/** Arabic-Indic and Persian digits to 0–9 (people may type either). */
export function toWesternDigits(s: string): string {
  return s.replace(/[٠-٩۰-۹]/g, (d) => String(EASTERN.includes(d) ? EASTERN.indexOf(d) : PERSIAN.indexOf(d)))
}

/**
 * A Saudi mobile number in E.164 form ("+9665XXXXXXXX"), or null when it isn't one.
 * Accepts 05XXXXXXXX, 5XXXXXXXX, 9665XXXXXXXX, +9665XXXXXXXX and 009665XXXXXXXX,
 * with spaces, dashes or brackets.
 */
export function normalizeSaudiMobile(input: string): string | null {
  const raw = toWesternDigits(input ?? '').trim()
  if (!/^[+\d\s\-().]+$/.test(raw)) return null
  let d = raw.replace(/\D/g, '')
  if (raw.startsWith('+')) {
    if (!d.startsWith('966')) return null
    d = d.slice(3)
  } else if (d.startsWith('00966')) d = d.slice(5)
  else if (d.startsWith('966')) d = d.slice(3)
  else if (d.startsWith('0')) d = d.slice(1)
  return /^5\d{8}$/.test(d) ? `+966${d}` : null
}

/** "+966 5X XXX XXXX" for showing, wrapped so it reads left to right inside Arabic text. */
export function displaySaudiMobile(e164: string): string {
  const d = e164.replace(/^\+966/, '')
  if (!/^5\d{8}$/.test(d)) return e164
  return `⁦+966 ${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5)}⁩`
}

/** Six digits, from whatever was typed or pasted. */
export function cleanCode(input: string): string {
  return toWesternDigits(input ?? '').replace(/\D/g, '').slice(0, CODE_LENGTH)
}

/**
 * Whether this sign-in must verify a phone before going on. Only accounts still
 * choosing their role (new ones) are asked; existing accounts are never blocked
 * and can verify from Profile.
 */
export function needsPhoneVerification(
  user: { phoneConfirmed?: boolean } | null | undefined,
  profile: { role?: string | null } | null | undefined,
  enabled: boolean = PHONE_VERIFY_ENABLED,
): boolean {
  return !!(enabled && user && !user.phoneConfirmed && !profile?.role)
}

export type PhoneErrorKey =
  | 'auth.phoneInUse' | 'auth.phoneTooSoon' | 'auth.codeExpired'
  | 'auth.codeInvalid' | 'auth.phoneSendFailed'

/** The message to show for a Supabase Auth error while sending or checking a code. */
export function phoneErrorKey(err: { code?: string; message?: string; status?: number } | null | undefined, stage: 'send' | 'verify'): PhoneErrorKey {
  const code = (err?.code ?? '').toLowerCase()
  const msg = (err?.message ?? '').toLowerCase()
  if (code === 'phone_exists' || msg.includes('already been registered') || msg.includes('already registered')) return 'auth.phoneInUse'
  if (code.includes('rate_limit') || err?.status === 429 || msg.includes('rate limit') || msg.includes('only request this after')) return 'auth.phoneTooSoon'
  if (stage === 'verify') {
    if (code === 'otp_expired' || msg.includes('expired')) return 'auth.codeExpired'
    return 'auth.codeInvalid'
  }
  return 'auth.phoneSendFailed'
}
