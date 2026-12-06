/**
 * File 06 — V1 vital-sign and glucose response rules (adult, provisional).
 *
 * Every cutoff here is a Prevelet application rule from the 11 Oct 2026
 * physician-founder review, NOT a certified emergency algorithm and NOT proof
 * that the bracelet can support it. They live in ONE table (V1_RULES) so the
 * clinical/regulatory review can change them without touching call sites.
 *
 * The notification contract (V1 Backend & Functional Specification, 5 Dec 2026,
 * section 2, replacing File 06's):
 *   - heart rate, SpO₂, skin temperature and HRV never notify anyone (trends only);
 *   - estimated BP notifies only at ≥180 systolic or ≥120 diastolic (BP_ALERT_01,
 *     a verification notice), and only once V1_SCOPE.bpVerificationAlert is on
 *     after sensor validation;
 *   - glucose: urgent on the first reading <54 or ≥300 mg/dL, no repeat needed
 *     and no 250 band; manual entries are stored only (glucose-ingest);
 *   - no vital reading ever runs the Level 3 workflow (falls only);
 *   - a reading entered for an EARLIER time never alerts as if happening now.
 * The bands below still sort readings for the quality check (an extreme
 * estimate waits for a re-check); they are never shown as normal / abnormal.
 */

export const V1_RULES_VERSION = 'file06-v1-2026-10-11'

export const V1_RULES = {
  hrResting: { trendHigh: 101, inform: 130, urgent: 150, extreme: 190, lowTrend: 59, concerningLow: 49, urgentLow: 40 },
  hrExercise: { trend: 170, inform: 190, urgent: 200 },
  bp: {
    /** BP_ALERT_01 (spec 2.1): either number, inclusive. */
    verifySys: 180, verifyDia: 120,
    elevatedSys: 130, elevatedDia: 80,
    informSys: 160, informDia: 100,
    urgentSys: 180, urgentDia: 120,
    lowSys: 90, lowDia: 60,
  },
  temperature: { informC: 38, strongC: 39.4, lowC: 35 },
  spo2: { slightlyLow: 94, low: 92, veryLow: 88 },
  /** Spec 2.4: <54 urgent low, 54 to <70 low, 70 to 180 in range, >180 to <300 high, ≥300 urgent high. */
  glucose: { urgentLow: 54, low: 70, high: 180, veryHigh: 300 },
} as const

export type ResponseType = 'record' | 'inform' | 'urgent'
export type VitalMetric = 'hr' | 'hr_exercise' | 'bp' | 'temperature' | 'spo2' | 'glucose'

export interface VitalResponse {
  metric: VitalMetric
  /** Stable band id, e.g. 'hr_130_149' — also the alert code prefix. */
  band: string
  response: ResponseType
  /** In-app guidance for the wearer (t key), or null when there is nothing to say. */
  wearerKey: string | null
  /** May the wearer get an outside-app push for this? */
  wearerPush: boolean
  /** ONE ordinary informational caregiver update (never a Level 3 siren). */
  caregiverFyi: boolean
  /** An estimated extreme: re-check quality before treating it as real. */
  needsValidation: boolean
  /** Severity for the alerts table when an alert row is written. */
  severity: 'low' | 'medium' | 'high'
}

const R = V1_RULES

function res(
  metric: VitalMetric, band: string, response: ResponseType,
  o: Partial<Omit<VitalResponse, 'metric' | 'band' | 'response'>> = {},
): VitalResponse {
  return {
    metric, band, response,
    wearerKey: o.wearerKey ?? null,
    wearerPush: o.wearerPush ?? false,
    caregiverFyi: o.caregiverFyi ?? false,
    needsValidation: o.needsValidation ?? false,
    severity: o.severity ?? (response === 'urgent' ? 'high' : response === 'inform' ? 'medium' : 'low'),
  }
}

/** Resting (or unknown-activity) heart rate. Unknown activity is never assumed to be exercise. */
export function classifyRestingHr(bpm: number): VitalResponse {
  const h = R.hrResting
  // Spec 2.2: no heart-rate notification or guidance; the bands only drive the quality check.
  if (bpm >= h.extreme) return res('hr', 'hr_190_plus', 'urgent', { needsValidation: true })
  if (bpm >= h.urgent) return res('hr', 'hr_150_189', 'urgent', { needsValidation: true })
  if (bpm >= h.inform) return res('hr', 'hr_130_149', 'inform')
  if (bpm >= h.trendHigh) return res('hr', 'hr_101_129', 'record')
  if (bpm < h.urgentLow) return res('hr', 'hr_below_40', 'urgent', { needsValidation: true })
  if (bpm <= h.concerningLow) return res('hr', 'hr_40_49', 'inform')
  if (bpm <= h.lowTrend) return res('hr', 'hr_50_59', 'record')
  return res('hr', 'hr_60_100', 'record')
}

/** Heart rate while activity is KNOWN to be exercise. */
export function classifyExerciseHr(bpm: number): VitalResponse {
  const h = R.hrExercise
  if (bpm >= h.urgent) return res('hr_exercise', 'hrex_200_plus', 'urgent', { needsValidation: true })
  if (bpm >= h.inform) return res('hr_exercise', 'hrex_190_199', 'inform')
  if (bpm >= h.trend) return res('hr_exercise', 'hrex_170_189', 'record')
  return res('hr_exercise', 'hrex_below_170', 'record')
}

/**
 * Estimated blood pressure — either number qualifies. The same safety ranges
 * apply with or without diagnosed hypertension; the diagnosis changes only how
 * quiet trends are described (it never silences an important change).
 */
export function classifyBp(sys: number, dia: number, _opts: { hypertension?: boolean } = {}): VitalResponse {
  const b = R.bp
  // BP_ALERT_01 (spec 2.1): the only BP notice, sent only while V1_SCOPE.bpVerificationAlert is on.
  if (sys >= b.verifySys || dia >= b.verifyDia) {
    return res('bp', 'bp_above_180_120', 'urgent', { wearerKey: 'cv1.bp_180', wearerPush: true, caregiverFyi: true, needsValidation: true })
  }
  // The 160 and low-BP notices were removed by the V1 spec (2.1).
  if (sys < b.lowSys || dia < b.lowDia) return res('bp', 'bp_below_90_60', 'inform')
  if (sys >= b.informSys || dia >= b.informDia) return res('bp', 'bp_160_180', 'inform', { needsValidation: true })
  if (sys >= b.elevatedSys || dia >= b.elevatedDia) return res('bp', 'bp_130_159', 'record')
  return res('bp', 'bp_below_130_80', 'record')
}

/**
 * Estimated temperature. In-app explanation only — never a push.
 *
 * `skin`: the value is WRIST SKIN temperature (the cellular watches). Worn,
 * skin reads ~32–34 °C — below the <35 °C body-temperature rule all the time —
 * so for skin readings the low band is not applied (it would flag every
 * normal reading and feed the tier engine). Raised readings still count:
 * skin runs below core, so a high skin value under-reports rather than
 * false-alarms. Deliberate divergence pending clinical review (same as
 * mt4-ingest).
 */
export function classifyTemperature(c: number, opts: { skin?: boolean } = {}): VitalResponse {
  const t = R.temperature
  // Spec 2.3: no fixed normal range, no guidance, no notifications.
  if (c < t.lowC && !opts.skin) return res('temperature', 'temp_below_35', 'urgent')
  if (c >= t.strongC) return res('temperature', 'temp_39_4_plus', 'inform')
  if (c >= t.informC) return res('temperature', 'temp_38_39_3', 'inform')
  return res('temperature', 'temp_35_37_9', 'record')
}

/** Estimated SpO₂. In-app explanation only — no automated oxygen push in V1. */
export function classifySpo2(pct: number): VitalResponse {
  const s = R.spo2
  // Spec 2.2: no SpO₂ notification or guidance.
  if (pct <= s.veryLow) return res('spo2', 'spo2_88_below', 'urgent')
  if (pct <= s.low) return res('spo2', 'spo2_89_92', 'inform')
  if (pct <= s.slightlyLow) return res('spo2', 'spo2_93_94', 'inform')
  return res('spo2', 'spo2_95_100', 'record')
}

/**
 * Blood glucose (V1 backend spec 2.4). Urgent on the FIRST reading <54 or ≥300:
 * no repeat reading, no delay and no 250 band. The low and high regular notices
 * on a range change wait for approved debounce rules
 * (V1_SCOPE.glucoseRangeTransitions), so only urgent readings push today.
 *
 * `historical`: the reading was taken at an earlier time than now (entered
 * late): it is interpreted on screen but never alerts as happening now.
 */
export function classifyGlucose(mgdl: number, opts: { historical?: boolean } = {}): VitalResponse {
  const g = R.glucose
  let r: VitalResponse
  if (mgdl < g.urgentLow) r = res('glucose', 'glucose_below_54', 'urgent', { wearerKey: 'cv1.glucose_below54', wearerPush: true, caregiverFyi: true })
  else if (mgdl < g.low) r = res('glucose', 'glucose_54_69', 'inform', { wearerKey: 'cv1.glucose_54_69' })
  else if (mgdl <= g.high) r = res('glucose', 'glucose_70_180', 'record', { wearerKey: 'cv1.glucose_70_180' })
  else if (mgdl < g.veryHigh) r = res('glucose', 'glucose_181_299', 'inform', { wearerKey: 'cv1.glucose_181_249' })
  else r = res('glucose', 'glucose_300_plus', 'urgent', { wearerKey: 'cv1.glucose_300', wearerPush: true, caregiverFyi: true })

  if (opts.historical) {
    // Interpreted on screen, never pushed or escalated as current.
    return { ...r, wearerPush: false, caregiverFyi: false, wearerKey: r.response === 'record' ? r.wearerKey : 'cv1.glucose_historical' }
  }
  return r
}

/** A manual reading is "historical" when it was measured more than this long before it was saved. */
export const HISTORICAL_ENTRY_MINUTES = 60

export function isHistoricalEntry(measuredAt: Date, savedAt: Date = new Date()): boolean {
  return savedAt.getTime() - measuredAt.getTime() > HISTORICAL_ENTRY_MINUTES * 60_000
}

// ─── Reading validation (File 06 §3) ───────────────────────────────────────

/**
 * An extreme ESTIMATED reading that arrives amid normal ones is not medically
 * confirmed until a re-check agrees. Returns 'unverified' for an extreme that
 * disagrees sharply with the recent reliable readings, so it is kept as a
 * quality event — excluded from trends, charts and the physician report, and
 * never pushed — until a confirming reading follows.
 *
 * `recent` are the latest reliable values of the same metric, newest first.
 */
export function readingQuality(
  value: number, response: VitalResponse, recent: number[],
): 'reliable' | 'unverified' {
  if (!response.needsValidation) return 'reliable'
  const ref = recent.slice(0, 3)
  if (ref.length === 0) return 'unverified'
  // A confirming neighbour: a recent reading in the same response band.
  const confirming = ref.some((v) => Math.abs(v - value) <= Math.max(10, value * 0.1))
  return confirming ? 'reliable' : 'unverified'
}

/** Glucose bands as the patient sees them on screen (tone for the colour + icon pairing). */
export function glucoseTone(r: VitalResponse): 'normal' | 'elevated' | 'high' {
  if (r.response === 'urgent') return 'high'
  if (r.response === 'inform') return 'elevated'
  return 'normal'
}
