/** Shared types for the Prevelet clinical engine. */

export type ClinicalDomain =
  | 'diabetes' | 'hypertension' | 'dementia' | 'heart_failure'
  | 'ckd' | 'polypharmacy' | 'post_discharge' | 'general'

export type Severity = 'info' | 'warning' | 'urgent' | 'emergency'
export type Recipient = 'patient' | 'caregiver' | 'emergency'

export interface ClinicalAlert {
  code: string                 // stable id, e.g. 'glucose_critical_low'
  domain: ClinicalDomain
  severity: Severity
  recipient: Recipient
  title: string
  message: string              // English
  messageAr?: string           // Arabic (bilingual per spec)
  value?: number
  source: string               // guideline reference from the spec
  /** booster key for the risk-tier engine, if this event feeds tier scoring */
  booster?: string
}

export interface Sample { v: number; at: string; tag?: string; position?: string }

/** Everything the engine needs to assess one patient. All arrays newest-first. */
export interface ClinicalContext {
  now: string
  age?: number | null
  profile: {
    has_diabetes: boolean
    has_hypertension: boolean
    has_heart_failure: boolean
    has_ckd: boolean
    has_dementia: boolean
    ckd_stage: string | null
    egfr: number | null
    on_anticoagulant: boolean
    lives_alone: boolean
    baseline_weight_kg: number | null
    safe_zone_lat: number | null
    safe_zone_lng: number | null
    safe_zone_radius_m: number | null
    night_start: string | null
    night_end: string | null
    post_discharge_active: boolean
    post_discharge_at: string | null
    post_discharge_surgery: boolean
  }
  glucoseMmol: Sample[]         // converted to mmol/L
  bp: { sys: number; dia: number; at: string; position?: string }[]
  spo2: Sample[]
  hr: Sample[]
  temp: Sample[]                // body temperature °C (NEWS2 baseline)
  weights: { kg: number; at: string }[]
  hba1c: { pct: number; at: string }[]
  footChecks: { status: string; at: string }[]
  woundChecks: { status: string; at: string }[]
  wellbeing: { score: number; at: string }[]
  meds: { name: string; drug_class: string | null }[]
  /** consecutive missed scheduled doses (no response within window) */
  missedDoseStreak: number
  lastMovementAt?: string | null
  lastDeviceContactAt?: string | null
  location?: { lat: number; lng: number; at: string }[]
  recentFall: boolean
  /** prior hospital admission within 6 months (readmission scoring) */
  priorAdmission6mo?: boolean
  caregiverInactive48h?: boolean
  /** cm — required for BMI; omit and only age modifiers apply. */
  heightCm?: number | null
  /**
   * Caregiver threshold overrides, keyed by THRESHOLD_REGISTRY key. Loaded once
   * per assessment; evaluators read them through th(). Absent = documented
   * defaults, which is the normal case.
   */
  thresholds?: Record<string, number>
}

export const hoursBetween = (aIso: string, bIso: string) =>
  Math.abs(new Date(aIso).getTime() - new Date(bIso).getTime()) / 36e5
export const daysBetween = (aIso: string, bIso: string) => hoursBetween(aIso, bIso) / 24

/** mean & sample SD of a numeric array */
export function meanSd(xs: number[]): { mean: number; sd: number } {
  if (xs.length === 0) return { mean: 0, sd: 0 }
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length
  if (xs.length < 2) return { mean, sd: 0 }
  const variance = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1)
  return { mean, sd: Math.sqrt(variance) }
}
