/**
 * File 06 — V1 vital-sign and glucose response rules (adult, provisional).
 *
 * Every cutoff here is a Prevelet application rule from the 11 Oct 2026
 * physician-founder review, NOT a certified emergency algorithm and NOT proof
 * that the bracelet can support it. They live in ONE table (V1_RULES) so the
 * clinical/regulatory review can change them without touching call sites.
 *
 * The notification contract this enforces:
 *   - three response types: record (no push), inform, urgent;
 *   - the automatic Level 3 caregiver emergency workflow is for qualifying
 *     FALLS only — no vital reading ever produces it;
 *   - heart rate and blood pressure are the only vitals that may leave the
 *     app as a push; temperature and SpO₂ are explained in-app only;
 *   - glucose has its own dedicated alerts;
 *   - a manually entered reading for an EARLIER time never alerts as if it
 *     were happening now.
 */

export const V1_RULES_VERSION = 'file06-v1-2026-10-11'

export const V1_RULES = {
  hrResting: { trendHigh: 101, inform: 130, urgent: 150, extreme: 190, lowTrend: 59, concerningLow: 49, urgentLow: 40 },
  hrExercise: { trend: 170, inform: 190, urgent: 200 },
  bp: {
    elevatedSys: 130, elevatedDia: 80,
    informSys: 160, informDia: 100,
    urgentSys: 180, urgentDia: 120,
    lowSys: 90, lowDia: 60,
  },
  temperature: { informC: 38, strongC: 39.4, lowC: 35 },
  spo2: { slightlyLow: 94, low: 92, veryLow: 88 },
  glucose: { urgentLow: 54, low: 70, high: 180, alertHigh: 250, veryHigh: 300 },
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
  if (bpm >= h.extreme) return res('hr', 'hr_190_plus', 'urgent', { wearerKey: 'cv1.hr_190', wearerPush: true, caregiverFyi: true, needsValidation: true })
  if (bpm >= h.urgent) return res('hr', 'hr_150_189', 'urgent', { wearerKey: 'cv1.hr_150_189', wearerPush: true, caregiverFyi: true, needsValidation: true })
  if (bpm >= h.inform) return res('hr', 'hr_130_149', 'inform', { wearerKey: 'cv1.hr_130_149', wearerPush: true, caregiverFyi: true })
  if (bpm >= h.trendHigh) return res('hr', 'hr_101_129', 'record')
  if (bpm < h.urgentLow) return res('hr', 'hr_below_40', 'urgent', { wearerKey: 'cv1.hr_below_40', wearerPush: true, needsValidation: true })
  if (bpm <= h.concerningLow) return res('hr', 'hr_40_49', 'inform', { wearerKey: 'cv1.hr_40_49' })
  if (bpm <= h.lowTrend) return res('hr', 'hr_50_59', 'record')
  return res('hr', 'hr_60_100', 'record')
}

/** Heart rate while activity is KNOWN to be exercise. */
export function classifyExerciseHr(bpm: number): VitalResponse {
  const h = R.hrExercise
  if (bpm >= h.urgent) return res('hr_exercise', 'hrex_200_plus', 'urgent', { wearerKey: 'cv1.hrex_200', wearerPush: true, caregiverFyi: true, needsValidation: true })
  if (bpm >= h.inform) return res('hr_exercise', 'hrex_190_199', 'inform', { wearerKey: 'cv1.hrex_190_199', wearerPush: true })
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
  if (sys > b.urgentSys || dia > b.urgentDia) {
    return res('bp', 'bp_above_180_120', 'urgent', { wearerKey: 'cv1.bp_180', wearerPush: true, caregiverFyi: true, needsValidation: true })
  }
  if (sys < b.lowSys || dia < b.lowDia) {
    return res('bp', 'bp_below_90_60', 'inform', { wearerKey: 'cv1.bp_low', wearerPush: true, caregiverFyi: true })
  }
  if (sys >= b.informSys || dia >= b.informDia) {
    return res('bp', 'bp_160_180', 'inform', { wearerKey: 'cv1.bp_160', wearerPush: true, caregiverFyi: true, needsValidation: true })
  }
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
  if (c < t.lowC && !opts.skin) return res('temperature', 'temp_below_35', 'urgent', { wearerKey: 'cv1.temp_below35' })
  if (c >= t.strongC) return res('temperature', 'temp_39_4_plus', 'inform', { wearerKey: 'cv1.temp_394' })
  if (c >= t.informC) return res('temperature', 'temp_38_39_3', 'inform', { wearerKey: 'cv1.temp_38' })
  return res('temperature', 'temp_35_37_9', 'record')
}

/** Estimated SpO₂. In-app explanation only — no automated oxygen push in V1. */
export function classifySpo2(pct: number): VitalResponse {
  const s = R.spo2
  if (pct <= s.veryLow) return res('spo2', 'spo2_88_below', 'urgent', { wearerKey: 'cv1.spo2_88' })
  if (pct <= s.low) return res('spo2', 'spo2_89_92', 'inform', { wearerKey: 'cv1.spo2_89' })
  if (pct <= s.slightlyLow) return res('spo2', 'spo2_93_94', 'inform', { wearerKey: 'cv1.spo2_93' })
  return res('spo2', 'spo2_95_100', 'record')
}

/**
 * Blood glucose (dedicated sensor or manual).
 *
 * `historical`: the reading was taken at an earlier time than now (entered
 * late) — it is interpreted on screen but never alerts as happening now.
 * `persistent`: a high reading confirmed by a repeat (≥300 needs it to be urgent).
 */
export function classifyGlucose(mgdl: number, opts: { historical?: boolean; persistent?: boolean } = {}): VitalResponse {
  const g = R.glucose
  let r: VitalResponse
  if (mgdl < g.urgentLow) r = res('glucose', 'glucose_below_54', 'urgent', { wearerKey: 'cv1.glucose_below54', wearerPush: true, caregiverFyi: true })
  else if (mgdl < g.low) r = res('glucose', 'glucose_54_69', 'inform', { wearerKey: 'cv1.glucose_54_69', wearerPush: true })
  else if (mgdl <= g.high) r = res('glucose', 'glucose_70_180', 'record', { wearerKey: 'cv1.glucose_70_180' })
  else if (mgdl < g.alertHigh) r = res('glucose', 'glucose_181_249', 'record', { wearerKey: 'cv1.glucose_181_249' })
  else if (mgdl < g.veryHigh) r = res('glucose', 'glucose_250_299', 'inform', { wearerKey: 'cv1.glucose_250', wearerPush: true })
  else if (opts.persistent) r = res('glucose', 'glucose_300_plus', 'urgent', { wearerKey: 'cv1.glucose_300', wearerPush: true, caregiverFyi: true })
  else r = res('glucose', 'glucose_300_recheck', 'inform', { wearerKey: 'cv1.glucose_300_recheck', wearerPush: true })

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
