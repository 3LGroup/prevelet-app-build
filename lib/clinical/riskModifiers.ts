/**
 * §1 Patient-profile risk modifiers — age, body habitus, mobility, frailty.
 *
 * Clinical Layer doc, Layer 1: "Two patients with the same diagnosis can have
 * completely different monitoring logic based on their age, medications, and
 * history. The profile is not a form — it is the clinical brain of the system."
 *
 * Until now the profile drove only the CARE TIER (how often we check in). The
 * vital thresholds themselves were identical for a frail 88-year-old and a
 * 28-year-old athlete. This module closes that gap.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ⚠️  CLINICAL SIGN-OFF REQUIRED
 *
 * The source document states the PRINCIPLE (profile-adjusted monitoring) but
 * specifies no numeric age or BMI bands for vital thresholds — unlike the
 * glucose, BP and HF numbers, which it gives exactly and which are implemented
 * verbatim elsewhere.
 *
 * The bands below are therefore a DEFAULT, not a quoted specification. They
 * were chosen to be conservative, and they are deliberately one-directional:
 *
 *   • Modifiers may only ever TIGHTEN a threshold or RAISE severity.
 *   • They can never relax a threshold, suppress an alert, or lower urgency.
 *
 * So the worst case of a wrong band is a false positive (an extra caregiver
 * notification), never a missed deterioration. Every number lives here so a
 * clinician can review and change them in one place.
 * ─────────────────────────────────────────────────────────────────────────────
 */
import type { ClinicalContext, Severity } from './types'

// ── Age bands ────────────────────────────────────────────────────────────────
// Mirrors the care-tier ladder the doc DOES specify (Tier 2 at 70–79,
// Tier 3 at 80+) so the two stay conceptually aligned.
export const AGE_BANDS = {
  older: 70,      // 70–79  — reduced physiological reserve
  elderly: 80,    // 80+    — frailty assumed unless proven otherwise
} as const

// ── Body habitus ─────────────────────────────────────────────────────────────
// WHO BMI classes. Obesity does raise resting HR (Tocci 2026: 79.6 vs 75.7 bpm
// office, BMI>=35 vs normal weight) — which is precisely why tightening the
// ceiling for it is the wrong direction; see HR_CEILING_ADJUST above.
// Underweight in the elderly is a frailty and sarcopenia marker with its own
// poor outcomes.
export const BMI_BANDS = {
  underweight: 18.5,
  overweight: 25,
  obese: 30,
  severelyObese: 35,
} as const

/**
 * Heart-rate ceiling tightening, in bpm, subtracted from whatever ceiling the
 * condition module would otherwise apply.
 *
 * ⚠️ THE PUBLISHED EVIDENCE RUNS AGAINST THESE ADJUSTMENTS. Reviewed 2026-09-27.
 *
 * The original rationale here read: "an elevated resting rate carries more
 * meaning when reserve is lower." That is the one claim in this file a reviewer
 * with PubMed access can falsify, so it has been removed rather than left to be
 * found. What the literature actually shows:
 *
 *  • The normal range does not narrow with age. Rijnbeek 2014 (n=13,354
 *    cardiologically healthy) puts the 98th centile at ~95 bpm in mid-life and
 *    ~97-102 bpm at 70-89. Subtracting 5-10 bpm at 70+/80+ tightens against a
 *    distribution that, if anything, widens.
 *  • The hazard of an elevated resting rate gets WEAKER with age, not stronger.
 *    UK Biobank (n~501k): all-cause mortality HR per 10 bpm falls from 1.30
 *    (<50y) to 1.15 (>=60y), significant age interaction. The Danish 1905
 *    Cohort (median age 95) found no association at all.
 *  • Obesity RAISES resting HR by ~4 bpm at BMI>=35 (Tocci 2026, n=10,003), so
 *    tightening the ceiling for obesity stacks a tighter limit on a higher
 *    baseline and roughly doubles the effective tightening.
 *  • The RCP considered and rejected exactly this: gender, ethnicity and
 *    obesity "should not form part of the weighting or scoring system for the
 *    NEWS" (NEWS2 report p.18). Unadjusted NEWS2 performs well in the very old
 *    (Covino 2026, n=50,645 aged 80+, AUROC 0.782).
 *
 * The "worst case is a false positive" defence below is also weaker than it
 * reads: Zahradka 2022 measured a ~46% rise in alerting patients when a
 * tachycardia threshold moved from 131 to 100 bpm, and alert fatigue in a
 * home-monitored elderly population is itself a safety hazard.
 *
 * These values are therefore NOT ready for a regulatory claim. They are left in
 * force because removing them makes the system less sensitive, which is a
 * clinical decision and not an engineering one. Bring them to clinical sign-off
 * with the evidence above. The documented alternative is to keep the fixed
 * 50/110/130 bands for all adults and get personalisation from dwell time
 * instead (Sigvardt 2026: NEWS-derived limits plus duration criteria cut alerts
 * from 74 to 5 per patient per day) and from clinician-set per-patient limits,
 * both of which have citations behind them.
 */
export const HR_CEILING_ADJUST = {
  age70to79: 5,
  age80plus: 10,
  obese: 5,          // BMI ≥ 30
  severelyObese: 8,  // BMI ≥ 35 (supersedes obese, not additive)
  /** Never tighten the ceiling below this, whatever the modifiers sum to. */
  floor: 95,
} as const

/**
 * Bradycardia floor, raised for the elderly.
 *
 * ⚠️ HIGHEST-PRIORITY ITEM FOR CLINICAL SIGN-OFF. The previous comment here read
 * "the same low rate is worse" in the elderly. Three guideline bodies say the
 * opposite: the 2018 ACC/AHA/HRS bradycardia guideline defines sinus
 * bradycardia as <50 bpm and notes slower rates are "part of normal aging";
 * ESC 2021 accepts 40-50 bpm at rest as a physiological finding; and Rijnbeek's
 * 2nd centile for men aged 80-89 is 40 bpm, the lowest of any adult band
 * (n=145 in that band, so quote it with that caveat).
 *
 * A floor of 55 would therefore flag a substantial share of healthy
 * 80-somethings. Left in force pending sign-off for the same reason as above,
 * but this is the one to review first.
 */
export const HR_FLOOR_ADJUST = { age80plus: 5, cap: 55 } as const

export interface RiskModifiers {
  age: number | null
  bmi: number | null
  ageBand: 'adult' | 'older' | 'elderly'
  bmiBand: 'unknown' | 'underweight' | 'normal' | 'overweight' | 'obese' | 'severely-obese'
  /** bpm subtracted from a condition's HR ceiling (0 = no change). */
  hrCeilingDelta: number
  /** bpm added to a condition's bradycardia floor (0 = no change). */
  hrFloorDelta: number
  /** True when the profile alone justifies raising an alert one level. */
  escalateOneLevel: boolean
  /** Human-readable reasons, surfaced in the alert `source` for auditability. */
  reasons: string[]
}

/** BMI from the HF dry weight and recorded height. Null when either is absent. */
export function computeBmi(weightKg: number | null | undefined, heightCm: number | null | undefined): number | null {
  if (!weightKg || !heightCm || heightCm <= 0) return null
  const m = heightCm / 100
  const bmi = weightKg / (m * m)
  return Number.isFinite(bmi) ? Math.round(bmi * 10) / 10 : null
}

function bmiBand(bmi: number | null): RiskModifiers['bmiBand'] {
  if (bmi == null) return 'unknown'
  if (bmi < BMI_BANDS.underweight) return 'underweight'
  if (bmi >= BMI_BANDS.severelyObese) return 'severely-obese'
  if (bmi >= BMI_BANDS.obese) return 'obese'
  if (bmi >= BMI_BANDS.overweight) return 'overweight'
  return 'normal'
}

/**
 * Derive the profile modifiers for a patient.
 *
 * `heightCm` is optional; without it BMI is unknown and only the age modifiers
 * apply. That is the correct degradation — we never guess body habitus.
 */
export function computeRiskModifiers(ctx: ClinicalContext, heightCm?: number | null): RiskModifiers {
  const age = ctx.age ?? null
  const bmi = computeBmi(ctx.profile.baseline_weight_kg, heightCm ?? null)
  const band = bmiBand(bmi)
  const reasons: string[] = []

  let hrCeilingDelta = 0
  let hrFloorDelta = 0

  const ageBand: RiskModifiers['ageBand'] =
    age == null ? 'adult' : age >= AGE_BANDS.elderly ? 'elderly' : age >= AGE_BANDS.older ? 'older' : 'adult'

  if (ageBand === 'elderly') {
    hrCeilingDelta += HR_CEILING_ADJUST.age80plus
    hrFloorDelta += HR_FLOOR_ADJUST.age80plus
    reasons.push(`age ${age} (80+)`)
  } else if (ageBand === 'older') {
    hrCeilingDelta += HR_CEILING_ADJUST.age70to79
    reasons.push(`age ${age} (70–79)`)
  }

  // Obesity classes do NOT stack — the more severe one replaces the milder.
  if (band === 'severely-obese') {
    hrCeilingDelta += HR_CEILING_ADJUST.severelyObese
    reasons.push(`BMI ${bmi} (severe obesity)`)
  } else if (band === 'obese') {
    hrCeilingDelta += HR_CEILING_ADJUST.obese
    reasons.push(`BMI ${bmi} (obesity)`)
  } else if (band === 'underweight' && ageBand !== 'adult') {
    // Low BMI in an older patient is a frailty marker, not a reassurance.
    reasons.push(`BMI ${bmi} (underweight, frailty risk)`)
  }

  // Frailty composite: 80+ AND (obese or underweight) justifies one extra level.
  const escalateOneLevel =
    ageBand === 'elderly' && (band === 'severely-obese' || band === 'obese' || band === 'underweight')

  if (escalateOneLevel) reasons.push('80+ with adverse body habitus')

  return { age, bmi, ageBand, bmiBand: band, hrCeilingDelta, hrFloorDelta, escalateOneLevel, reasons }
}

/** Apply the ceiling tightening, respecting the absolute floor. */
export function adjustedHrCeiling(base: number, m: RiskModifiers): number {
  return Math.max(HR_CEILING_ADJUST.floor, base - m.hrCeilingDelta)
}

/** Apply the bradycardia-floor raise, respecting the absolute cap. */
export function adjustedHrFloor(base: number, m: RiskModifiers): number {
  return Math.min(HR_FLOOR_ADJUST.cap, base + m.hrFloorDelta)
}

const ORDER: Severity[] = ['info', 'warning', 'urgent', 'emergency']
/** One level up, never down. */
export function bumpSeverity(s: Severity): Severity {
  return ORDER[Math.min(ORDER.length - 1, ORDER.indexOf(s) + 1)]
}
