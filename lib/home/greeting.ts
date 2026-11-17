/**
 * The Home greeting (Nov 2026 item 8).
 *
 * English stays "Hello, {preferredName}." at every hour. Arabic greets by time of
 * day: morning until noon, evening after that, in the founder's wording. Shown
 * in-app only, never as a standalone daily push. The preferred name is used, not
 * the legal name.
 */
import { t, LANG } from '../i18n'
import { arabicGreetingKey } from '../arabicType'

export function homeGreeting(preferredName: string | null | undefined, now: Date = new Date()): string {
  const name = preferredName?.trim()
  if (!name) return t('ind.greetingNoName')
  if (LANG !== 'ar') return t('ind.greeting', { name })
  return t(arabicGreetingKey(now.getHours()), { name })
}
