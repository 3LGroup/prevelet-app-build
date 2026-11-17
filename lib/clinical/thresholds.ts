/**
 * Prevelet Clinical Thresholds — Engineering Clinical Spec (June 2026).
 *
 * Every value here is sourced from a named clinical guideline in the spec.
 * DO NOT change a threshold without clinical sign-off (patient-safety rule).
 * Glucose is canonical in mmol/L (spec §1); readings stored in mg/dL are
 * converted on the way in (mg/dL ÷ 18 = mmol/L).
 */

export const MGDL_PER_MMOL = 18
export const toMmol = (mgdl: number) => Math.round((mgdl / MGDL_PER_MMOL) * 10) / 10
export const toMgdl = (mmol: number) => Math.round(mmol * MGDL_PER_MMOL)

// ── §1 Diabetes — glucose (mmol/L) ───────────────────────────────────────────
export const GLUCOSE = {
  criticalLow: 3.0,     // < 3.0  EMERGENCY (caregiver + emergency contact)
  warningLow: 3.9,      // 3.0–3.9 urgent (caregiver)
  fastingTargetLow: 4.0,
  fastingTargetHigh: 7.0,
  postMealTarget: 10.0, // <10 2h post-meal = OK
  mildHyperHigh: 13.9,  // 10.1–13.9 soft nudge (patient)
  warningHigh: 16.6,    // 14.0–16.6 caregiver
  criticalHigh: 16.7,   // ≥16.7 EMERGENCY
  // Dementia-modified (§3.1 / §7)
  dementiaWarningLow: 4.5,
  dementiaWarningHigh: 12.0,
  // DM+HF post-meal tightened (§7)
  dmHfPostMealTarget: 8.5,
  tirLow: 3.9, tirHigh: 10.0, tirWindowDays: 14, tirMinReadingsPct: 70,
} as const

// ── §1.2 HbA1c (%) ───────────────────────────────────────────────────────────
export const HBA1C = {
  controlled: 7.0,        // <7
  borderlineHigh: 8.0,    // 7.0–8.0
  poorHigh: 10.0,         // 8.1–10.0
  // >10 critically high
  highRiskGlucose: 8.0,   // HbA1c>8 = high-risk (med adherence 5+ rule)
} as const

// ── §1.5 Medication adherence escalation (consecutive missed) ────────────────
export const ADHERENCE = { repeat: 1, softNudge: 2, alertCaregiver: 3, physicianReview: 5, dementiaAlert: 2, missWindowMin: 30 } as const

// ── §2 Hypertension (mmHg) ───────────────────────────────────────────────────
export const BP = {
  elevatedSys: 120,
  stage1Sys: 130, stage1Dia: 80,
  stage2Sys: 140, stage2Dia: 90,
  urgencySys: 180, urgencyDia: 120,
  dementiaUrgencySys: 160,     // §3.1/§7
  ckdTargetSys: 130, ckdTargetDia: 80, // §5/§7
  morningSurgeLog: 20, morningSurgeFlag: 35, // §2.2
  morningSurgePatternDays: 3, // doc: 3+ days of surge = physician flag
  orthostaticSysDrop: 20, orthostaticDiaDrop: 10, // §2.3
  variabilityElevated: 8, variabilityHigh: 15, variabilityMinReadings: 5, variabilityWindowDays: 7, // §2.4
} as const

// ── §3 Dementia ──────────────────────────────────────────────────────────────
export const DEMENTIA = {
  hrElevated: 100,          // vs 110 standard
  spo2Warning: 95,          // vs 93 standard
  inactivityHours: 24,      // vs 48 standard
  deviceRemovedHours: 2,
  geofenceUrgentExitMin: 30,
} as const

// ── §4 Heart Failure ─────────────────────────────────────────────────────────
export const HF = {
  weightGain1d: 1.0,        // ≥1kg overnight soft (patient)
  weightGain2d: 2.0,        // ≥2kg/2d caregiver
  weightGain3d: 2.0,        // >2kg/3d — the doc's headline HF alert
  weightGain7d: 2.5,        // ≥2.5kg/7d urgent
  weightLoss3d: 3.0,        // >3kg loss/3d alert
  hfCkdWeightGain: 1.5,     // §7 HF+CKD tightened
  spo2Normal: 95, spo2Warn: 92, spo2Urgent: 90, // ≥95 ok, 92–94 caregiver, 90–91 urgent, <90 emergency
  hfCkdSpo2Warn: 94,        // §7
  hrLow: 50, hrSoftHigh: 100, hrHigh: 110, hrEmergency: 130,
  pndStartHour: 0, pndEndHour: 5, pndSpo2: 94, pndWindowMin: 15,
} as const

// ── §4.2 generic SpO2 (also used outside HF) ─────────────────────────────────
export const SPO2 = { normal: 95, warn: 92, urgent: 90 } as const

// ── §5 CKD eGFR staging ──────────────────────────────────────────────────────
export const CKD_STAGE_BY_EGFR = (egfr: number): '1'|'2'|'3a'|'3b'|'4'|'5' =>
  egfr >= 90 ? '1' : egfr >= 60 ? '2' : egfr >= 45 ? '3a' : egfr >= 30 ? '3b' : egfr >= 15 ? '4' : '5'
export const CKD = { drugFlagFromStage: ['3b','4','5'], escalateAllFromStage: ['4','5'] } as const

// ── §6 Polypharmacy fall-risk points by drug class ───────────────────────────
export const POLYPHARMACY = { threshold: 5, fallRiskActivate: 3 } as const
export const FALL_RISK_POINTS: Record<string, number> = {
  antihypertensive: 1, // (≥2 antihypertensives → +1, handled in evaluator)
  benzodiazepine: 2,
  ssri: 1,
  antipsychotic: 2,
  opioid: 2,
  diuretic: 1,
  anticonvulsant: 1,
}

// ── §8 Post-discharge phases + readmission ───────────────────────────────────
export const POST_DISCHARGE = {
  // Doc: Critical Days 1-3, High Watch Days 4-14, Stabilization Days 15-30.
  phase1Days: 3, phase2Days: 14, totalDays: 30,
  phase1Tighten: 0.15, phase2Tighten: 0.10, phase3Tighten: 0,
} as const
export const READMISSION_POINTS = {
  age75: 15, priorAdmission6mo: 20, fivePlusMeds: 10, dmPoorControl: 15,
  hf: 20, missedMed48h: 10, bpOutOfTarget48h: 10, noDailyWeightHf: 10,
  livesAlone: 5, caregiverInactive48h: 5,
} as const
export const READMISSION_TIERS = { moderate: 31, high: 61, critical: 81 } as const

// ── §9 Risk tier baseline + boosters ─────────────────────────────────────────
export const TIER_BASELINE = {
  diabetes: 15, hypertensionStage2: 15, heartFailure: 25, ckdStage3plus: 20,
  dementia: 20, polypharmacy: 10, age75to84: 10, age85plus: 20, livesAlone: 10, postDischarge: 25,
} as const
export const TIER_BOOSTERS = {
  hypoEpisode: 20, htnUrgency: 20, spo2Under90: 25, fallDetected: 30,
  missed3Meds: 15, bpVariabilityHigh: 10, weightGainHf: 25, geofenceNightExit: 20,
  news2Medium: 15, news2High: 25, // §1 NEWS2 deterioration substrate (RCP/NHS)
  boosterActiveDays: 7,
} as const
export const TIER_BANDS = { amber: 31, red: 61 } as const // 0–30 T1, 31–60 T2, 61+ T3

// ── §1 Generic heart-rate band for patients with no condition module ─────────
// Base values; lib/clinical/riskModifiers.ts tightens them by age and BMI.
export const GENERIC_HR = { floor: 50, ceiling: 110, urgentCeiling: 130 } as const
