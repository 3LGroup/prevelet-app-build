/**
 * Validation shared by onboarding and Profile, so both accept and reject the
 * same values with the same words.
 */
import { t } from '../i18n'
import { ageFrom, localDateKey } from '../dates'

/** A date of birth we can believe: a real past date, age 0–120. */
export function dobProblem(d: Date | null): string | null {
  if (!d || isNaN(d.getTime())) return t('acct.dobRequired')
  if (d.getTime() > Date.now()) return t('acct.dobFuture')
  const age = ageFrom(localDateKey(d))
  if (age == null || age > 120) return t('acct.dobInvalid')
  return null
}

/** Weight is required (the heart-failure baseline) and bounded. */
export function weightProblem(kg: number | null): string | null {
  if (kg == null) return t('acct.weightRequired')
  if (kg < 20 || kg > 300) return t('acct.weightRange')
  return null
}

/** Height is optional; when given it must be plausible. */
export function heightProblem(cm: number | null): string | null {
  if (cm == null) return null
  if (cm < 100 || cm > 230) return t('acct.heightRange')
  return null
}

/** Collapse whitespace; empty → ''. */
export function cleanName(s: string): string {
  return s.trim().replace(/\s+/g, ' ')
}
