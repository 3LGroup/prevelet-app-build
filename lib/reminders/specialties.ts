/**
 * Quick specialty chips for an appointment. Choosing one saves the code in
 * `reminders.specialty` and the English name as the title (saved values stay
 * English; the display name comes from `rem.spec.<code>`). Free text is
 * always allowed instead.
 *
 * Pure module (no React Native imports).
 */
export interface Specialty {
  code: string
  /** English canonical name, saved as the reminder's title. */
  name: string
}

export const SPECIALTIES: readonly Specialty[] = [
  { code: 'family_medicine', name: 'Family Medicine' },
  { code: 'cardiology', name: 'Cardiology' },
  { code: 'endocrinology', name: 'Endocrinology' },
  { code: 'nephrology', name: 'Nephrology' },
  { code: 'internal_medicine', name: 'Internal Medicine' },
  { code: 'ophthalmology', name: 'Ophthalmology' },
  { code: 'dentistry', name: 'Dentistry' },
]

export function specialty(code: string | null | undefined): Specialty | undefined {
  if (!code) return undefined
  return SPECIALTIES.find((s) => s.code === code)
}

export const specialtyKey = (code: string) => `rem.spec.${code}`
