import { ClinicalContext } from './types'

export interface CareTierResult {
  tier: 1 | 2 | 3
  cadence: string
  cadenceAr: string
  reasons: string[]
}

/**
 * Layer 2 — Risk Stratification (monitoring cadence).
 * Distinct from the §9 risk-tier *score*: this decides how often the system
 * checks in / summarises / escalates.
 *  Tier 1 — Weekly  : single condition, well-controlled, under 70, no recent events
 *  Tier 2 — 48 hrs  : 2+ conditions, recent instability, or age 70–79
 *  Tier 3 — Daily   : 3+ conditions, 5+ meds, age 80+, or recent admission
 * De-escalation requires physician sign-off (handled outside the engine).
 */
export function computeCareTier(ctx: ClinicalContext, opts?: { unstable?: boolean }): CareTierResult {
  const p = ctx.profile
  const conditions = [p.has_diabetes, p.has_hypertension, p.has_heart_failure, p.has_ckd, p.has_dementia].filter(Boolean).length
  const meds = ctx.meds.length
  const age = ctx.age ?? 0
  const recentAdmission = p.post_discharge_active
  const unstable = opts?.unstable ?? false

  const reasons: string[] = []
  let tier: 1 | 2 | 3 = 1

  if (conditions >= 3 || meds >= 5 || age >= 80 || recentAdmission) {
    tier = 3
    if (conditions >= 3) reasons.push('3+ conditions')
    if (meds >= 5) reasons.push('5+ medications')
    if (age >= 80) reasons.push('age 80+')
    if (recentAdmission) reasons.push('recent admission')
  } else if (conditions >= 2 || (age >= 70 && age <= 79) || unstable) {
    tier = 2
    if (conditions >= 2) reasons.push('2+ conditions')
    if (age >= 70 && age <= 79) reasons.push('age 70–79')
    if (unstable) reasons.push('recent instability')
  } else {
    tier = 1
    reasons.push('single condition, stable')
  }

  const cadence = tier === 3 ? 'Continuous vitals · Daily caregiver summary'
    : tier === 2 ? 'Vitals every 48 hrs · Weekly caregiver summary'
    : 'Weekly check-in · Monthly summary'
  const cadenceAr = tier === 3 ? 'مراقبة مستمرة · ملخص يومي لمقدّم الرعاية'
    : tier === 2 ? 'العلامات كل ٤٨ ساعة · ملخص أسبوعي'
    : 'فحص أسبوعي · ملخص شهري'

  return { tier, cadence, cadenceAr, reasons }
}

/** Check-in interval in days implied by the care tier. */
export const careTierCheckInDays = (tier: 1 | 2 | 3) => (tier === 3 ? 1 : tier === 2 ? 2 : 7)
