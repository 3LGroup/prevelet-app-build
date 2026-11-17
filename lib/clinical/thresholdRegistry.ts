/**
 * Tunable clinical thresholds — the registry behind the caregiver-facing
 * "Alert settings" screen.
 *
 * Each entry declares one adjustable number: where it comes from, what rule it
 * drives, what actually fires when it is crossed, and — critically — which
 * DIRECTION makes monitoring more sensitive.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY DIRECTION MATTERS
 *
 * A caregiver is usually a family member, not a clinician. Loosening a
 * threshold does not just change a number — it can silently switch off the
 * alert that would have caught a deterioration. Raising the hypoglycaemia line
 * from 3.9 to 3.0 does not "reduce noise", it removes the Level 1 warning
 * entirely.
 *
 * So every entry records `safeDirection`:
 *   'lower'  — a SMALLER value is more cautious (e.g. an HR ceiling)
 *   'higher' — a LARGER value is more cautious (e.g. a hypo floor)
 *
 * classifyChange() turns that into 'tighter' | 'looser' | 'unchanged', which
 * the UI uses to let a tightening through quietly and force an explicit,
 * audited confirmation for anything looser. `min`/`max` are hard stops that no
 * override may cross in either direction.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Defaults are the figures from the Clinical Layer document. They are the
 * single source of truth and are never mutated — an override is stored
 * separately, per patient, and merged at read time.
 */
import { GLUCOSE, HF, BP, GENERIC_HR, SPO2, POLYPHARMACY } from './thresholds'

export type SafeDirection = 'lower' | 'higher'
export type ChangeKind = 'tighter' | 'looser' | 'unchanged'

export interface ThresholdSpec {
  /** Stable key; also the storage key for an override. */
  key: string
  group: 'Heart rate' | 'Blood sugar' | 'Blood pressure' | 'Oxygen' | 'Weight' | 'Medications'
  label: string
  unit: string
  /** The documented default. Never mutated. */
  default: number
  /** Hard stops. No override may cross these, in either direction. */
  min: number
  max: number
  /** Which way is MORE cautious. */
  safeDirection: SafeDirection
  /** The rule in plain language — shown to the caregiver. */
  rule: string
  /** What actually happens when it is crossed. */
  fires: string
  /** Where the number comes from, for auditability. */
  source: string
  /** Conditions this only applies to; undefined = everyone. */
  appliesTo?: string
}

export const THRESHOLD_REGISTRY: ThresholdSpec[] = [
  // ── Heart rate ─────────────────────────────────────────────────────────────
  {
    key: 'hr.ceiling',
    group: 'Heart rate',
    label: 'Raised heart-rate line',
    unit: 'bpm',
    default: GENERIC_HR.ceiling,
    min: 90, max: 130,
    safeDirection: 'lower',
    rule: 'Alert when the resting heart rate goes above this. Automatically lowered for older adults and for a high or very low BMI.',
    fires: 'Caregiver warning. Becomes urgent for someone aged 80+ with a high or low BMI.',
    source: 'Matches the NEWS2 band edge exactly: >110 bpm is where NEWS2 scores 1 (RCP/NHS Chart 1), and it sits inside the NICE NG253 91-130 moderate-to-high band. Profile-adjusted by lib/clinical/riskModifiers.ts, whose age and BMI steps are NOT from NEWS2 and are unsourced. Confirm the NEWS2 derivation at clinical sign-off.',
  },
  {
    key: 'hr.urgentCeiling',
    group: 'Heart rate',
    label: 'Very high heart-rate line',
    unit: 'bpm',
    default: GENERIC_HR.urgentCeiling,
    min: 110, max: 160,
    safeDirection: 'lower',
    rule: 'Above this the rate is treated as urgent regardless of how the person feels.',
    fires: 'Urgent caregiver alert.',
    source: 'Matches the NEWS2 band edge exactly: >130 bpm is where NEWS2 scores 3 (RCP/NHS Chart 1), and NICE NG253 gives more than 130 beats per minute as its high-risk criterion. Two independent guidelines, exact match: this is the best-sourced number in the file.',
  },
  {
    key: 'hr.floor',
    group: 'Heart rate',
    label: 'Low heart-rate line',
    unit: 'bpm',
    default: GENERIC_HR.floor,
    min: 35, max: 60,
    safeDirection: 'higher',
    rule: 'Alert when the resting heart rate falls below this. Raised automatically for people aged 80+.',
    fires: 'Caregiver warning; urgent for a frail person aged 80+.',
    source: 'Matches the NEWS2 band edge exactly: <=50 bpm is where NEWS2 scores 1 (RCP/NHS Chart 1); it also matches the 2018 ACC/AHA/HRS sinus-bradycardia definition (<50 bpm) and the TIM-HF2 telemonitoring limit. The +5 bpm raise for age 80+ is NOT from NEWS2 and is unsourced. Confirm at clinical sign-off.',
  },
  {
    key: 'hf.hrHigh',
    group: 'Heart rate',
    label: 'Heart-failure heart-rate line',
    unit: 'bpm',
    default: HF.hrHigh,
    min: 90, max: 130,
    safeDirection: 'lower',
    rule: 'A tighter ceiling that replaces the general one for people with heart failure.',
    fires: 'Caregiver warning (hf_hr_high).',
    source: 'Clinical Layer doc — heart failure module',
    appliesTo: 'Heart failure',
  },

  // ── Blood sugar ────────────────────────────────────────────────────────────
  {
    key: 'glucose.warningLow',
    group: 'Blood sugar',
    label: 'Low blood sugar (Level 1)',
    unit: 'mmol/L',
    default: GLUCOSE.warningLow,
    min: 3.5, max: 5.0,
    safeDirection: 'higher',
    rule: 'Below this the reading counts as hypoglycaemia and the caregiver is told.',
    fires: 'Urgent caregiver alert.',
    source: 'Clinical Layer doc — hypoglycaemia Level 1 (3.9)',
    appliesTo: 'Diabetes',
  },
  {
    key: 'glucose.criticalLow',
    group: 'Blood sugar',
    label: 'Severe low blood sugar',
    unit: 'mmol/L',
    default: GLUCOSE.criticalLow,
    min: 2.5, max: 4.0,
    safeDirection: 'higher',
    rule: 'A medical emergency. Everyone is contacted, including emergency services.',
    fires: 'Emergency alert to all contacts.',
    source: 'Clinical Layer doc — hypoglycaemia Emergency (3.0)',
    appliesTo: 'Diabetes',
  },
  {
    key: 'glucose.dementiaWarningLow',
    group: 'Blood sugar',
    label: 'Low blood sugar — dementia',
    unit: 'mmol/L',
    default: GLUCOSE.dementiaWarningLow,
    min: 4.0, max: 6.0,
    safeDirection: 'higher',
    rule: 'A raised line for people who cannot reliably treat a low themselves. Also applied when 5 or more medications are taken.',
    fires: 'Urgent caregiver alert, earlier than the standard line.',
    source: 'Clinical Layer doc — dementia and polypharmacy (4.5)',
    appliesTo: 'Dementia or 5+ medications',
  },

  // ── Blood pressure ─────────────────────────────────────────────────────────
  {
    key: 'bp.morningSurgeFlag',
    group: 'Blood pressure',
    label: 'Morning surge size',
    unit: 'mmHg',
    default: BP.morningSurgeFlag,
    min: 20, max: 50,
    safeDirection: 'lower',
    rule: 'How much higher the morning reading has to be than the overnight average to count as a surge.',
    fires: 'Caregiver warning. On 3 separate days it escalates for physician review.',
    source: 'Clinical Layer doc — morning surge (35 mmHg)',
    appliesTo: 'Hypertension',
  },
  {
    key: 'bp.morningSurgePatternDays',
    group: 'Blood pressure',
    label: 'Surge days before escalating',
    unit: 'days',
    default: BP.morningSurgePatternDays,
    min: 2, max: 7,
    safeDirection: 'lower',
    rule: 'How many separate mornings must show a surge before it is escalated as a pattern.',
    fires: 'Urgent alert flagged for physician review.',
    source: 'Clinical Layer doc — 3+ days = physician flag',
    appliesTo: 'Hypertension',
  },

  // ── Oxygen ─────────────────────────────────────────────────────────────────
  {
    key: 'spo2.warn',
    group: 'Oxygen',
    label: 'Low oxygen line',
    unit: '%',
    default: SPO2.warn,
    min: 88, max: 95,
    safeDirection: 'higher',
    rule: 'Below this the oxygen level is treated as low.',
    fires: 'Caregiver alert; below the urgent line it escalates further.',
    source: 'Clinical Layer doc — SpO2 <92%',
  },

  // ── Weight ─────────────────────────────────────────────────────────────────
  {
    key: 'hf.weightGain3d',
    group: 'Weight',
    label: 'Weight gain over 3 days',
    unit: 'kg',
    default: HF.weightGain3d,
    min: 1.0, max: 4.0,
    safeDirection: 'lower',
    rule: 'A gain larger than this across three days suggests fluid building up.',
    fires: 'Urgent caregiver alert (hf_weight_3d).',
    source: 'Clinical Layer doc — heart failure, >2kg in 3 days',
    appliesTo: 'Heart failure',
  },
  {
    key: 'hf.weightGain7d',
    group: 'Weight',
    label: 'Weight gain over a week',
    unit: 'kg',
    default: HF.weightGain7d,
    min: 1.5, max: 5.0,
    safeDirection: 'lower',
    rule: 'A slower build-up of fluid across seven days.',
    fires: 'Urgent caregiver alert (hf_weight_7d).',
    source: 'Prevelet default — heart failure Rule of 2',
    appliesTo: 'Heart failure',
  },

  // ── Medications ────────────────────────────────────────────────────────────
  {
    key: 'polypharmacy.threshold',
    group: 'Medications',
    label: 'Polypharmacy count',
    unit: 'medications',
    default: POLYPHARMACY.threshold,
    min: 3, max: 10,
    safeDirection: 'lower',
    rule: 'Taking this many medications turns on interaction and fall-risk monitoring, and raises the low blood-sugar line.',
    fires: 'Ongoing monitoring, plus a note on every anomaly.',
    source: 'Clinical Layer doc — polypharmacy at 5+',
  },
]

export const REGISTRY_BY_KEY: Record<string, ThresholdSpec> =
  Object.fromEntries(THRESHOLD_REGISTRY.map((t) => [t.key, t]))

/** Is this value more cautious than the default, less cautious, or the same? */
export function classifyChange(spec: ThresholdSpec, value: number): ChangeKind {
  if (value === spec.default) return 'unchanged'
  const moreCautious = spec.safeDirection === 'lower' ? value < spec.default : value > spec.default
  return moreCautious ? 'tighter' : 'looser'
}

/** Clamp to the hard stops. Returns the default for anything non-finite. */
export function clampToBounds(spec: ThresholdSpec, value: number): number {
  if (!Number.isFinite(value)) return spec.default
  return Math.min(spec.max, Math.max(spec.min, value))
}

/** Plain-language explanation of what a change does, for the confirm dialog. */
export function describeChange(spec: ThresholdSpec, value: number): string {
  const kind = classifyChange(spec, value)
  if (kind === 'unchanged') return `Back to the standard ${spec.default}${spec.unit}.`
  if (kind === 'tighter') {
    return `More sensitive than the standard ${spec.default}${spec.unit} — you will be told sooner, and more often.`
  }
  return `LESS sensitive than the standard ${spec.default}${spec.unit}. Some readings that would have alerted you will no longer do so.`
}

/**
 * Resolve one threshold for an assessment.
 *
 * Returns the caregiver override when present, otherwise the documented
 * default. Always clamped to the registry bounds, so a bad stored value — or a
 * row written directly to the database, bypassing the app — can never push the
 * engine outside a safe range.
 *
 * Pure and synchronous on purpose: evaluators must stay testable without a
 * database. The overrides are loaded once into ClinicalContext.thresholds.
 */
export function th(
  ctx: { thresholds?: Record<string, number> } | null | undefined,
  key: string,
): number {
  const spec = REGISTRY_BY_KEY[key]
  if (!spec) throw new Error(`th(): "${key}" is not in THRESHOLD_REGISTRY`)
  const override = ctx?.thresholds?.[key]
  return override == null ? spec.default : clampToBounds(spec, override)
}
