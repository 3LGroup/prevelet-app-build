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
  // The full list behind "More specialties" (founder, 25 Nov 2026: "same thing with
  // specialities when booking an appointment"). The 7 above stay as the quick chips.
  { code: 'neurology', name: 'Neurology' },
  { code: 'pulmonology', name: 'Pulmonology' },
  { code: 'gastroenterology', name: 'Gastroenterology' },
  { code: 'rheumatology', name: 'Rheumatology' },
  { code: 'dermatology', name: 'Dermatology' },
  { code: 'orthopedics', name: 'Orthopedics' },
  { code: 'urology', name: 'Urology' },
  { code: 'ent', name: 'Ear, Nose and Throat (ENT)' },
  { code: 'psychiatry', name: 'Psychiatry' },
  { code: 'psychology', name: 'Psychology' },
  { code: 'geriatrics', name: 'Geriatrics' },
  { code: 'obstetrics_gynecology', name: 'Obstetrics and Gynecology' },
  { code: 'oncology', name: 'Oncology' },
  { code: 'hematology', name: 'Hematology' },
  { code: 'infectious_disease', name: 'Infectious Diseases' },
  { code: 'allergy_immunology', name: 'Allergy and Immunology' },
  { code: 'general_surgery', name: 'General Surgery' },
  { code: 'vascular_surgery', name: 'Vascular Surgery' },
  { code: 'cardiac_surgery', name: 'Cardiac Surgery' },
  { code: 'neurosurgery', name: 'Neurosurgery' },
  { code: 'plastic_surgery', name: 'Plastic Surgery' },
  { code: 'physical_therapy', name: 'Physical Therapy' },
  { code: 'nutrition', name: 'Clinical Nutrition' },
  { code: 'diabetes_education', name: 'Diabetes Education' },
  { code: 'pain_medicine', name: 'Pain Management' },
  { code: 'sleep_medicine', name: 'Sleep Medicine' },
  { code: 'audiology', name: 'Audiology (Hearing)' },
  { code: 'optometry', name: 'Optometry (Eye Test)' },
  { code: 'wound_care', name: 'Wound Care' },
  { code: 'podiatry', name: 'Foot Care (Podiatry)' },
  { code: 'radiology', name: 'Radiology (Imaging)' },
  { code: 'laboratory', name: 'Laboratory Tests' },
  { code: 'emergency_medicine', name: 'Emergency Medicine' },
  { code: 'home_care', name: 'Home Care' },
  { code: 'pharmacy', name: 'Pharmacy' },
]

export function specialty(code: string | null | undefined): Specialty | undefined {
  if (!code) return undefined
  return SPECIALTIES.find((s) => s.code === code)
}

/** The quick chips: the first 7. */
export const QUICK_SPECIALTY_COUNT = 7

export const specialtyKey = (code: string) => `rem.spec.${code}`
