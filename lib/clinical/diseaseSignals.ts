/**
 * Disease signals — longitudinal patterns in the connected vitals that are worth
 * a doctor's attention.
 *
 * ── WHAT THIS IS, AND WHAT IT IS NOT ────────────────────────────────────────
 * This does NOT diagnose. It detects a *pattern* across days or weeks and names
 * what that pattern is commonly associated with, so a caregiver knows to raise
 * it at the next appointment. Every output is phrased as something to discuss,
 * never as a finding. Nothing here changes a medication or replaces a clinician.
 *
 * The distinction matters for more than tone: an alert that says "blood oxygen
 * is low" is a measurement, while "this person may have sleep apnoea" is a
 * diagnostic claim, and the two sit in different SFDA classes. We stay on the
 * first side of that line by reporting the pattern and the association, and by
 * routing every signal to "discuss with the physician" rather than to an alarm.
 *
 * ── PROVENANCE ──────────────────────────────────────────────────────────────
 * Each signal carries a `basis` field saying where its numbers come from:
 *   'guideline' — a published threshold, named in `source`
 *   'internal'  — a Prevelet default chosen conservatively, NOT externally sourced
 * Same discipline as thresholdRegistry.ts. Anything marked 'internal' needs
 * clinical sign-off before it can be claimed in a regulatory submission.
 *
 * Pure functions, no Supabase and no React Native, so this runs under
 * `node --test` exactly as it runs in the app.
 */
import type { ClinicalContext, Sample, Severity } from './types'

export type SignalBasis = 'guideline' | 'internal'

export interface DiseaseSignal {
  code: string
  /** Plain-language pattern the data actually shows. */
  pattern: string
  /** What that pattern is commonly associated with. Never asserted as fact. */
  association: string
  /** What the caregiver should do. Always ends at a clinician. */
  action: string
  severity: Severity
  basis: SignalBasis
  source: string
  /** The numbers behind it, so a clinician can check our working. */
  evidence: Record<string, number | string>
}

const DAY = 86_400_000
const within = (s: { at: string }, now: number, days: number) =>
  now - new Date(s.at).getTime() <= days * DAY
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1)
const round = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d

/** Night is 22:00–06:00 local unless the profile says otherwise. */
function isNight(at: string, start = 22, end = 6): boolean {
  const h = new Date(at).getHours()
  return start > end ? h >= start || h < end : h >= start && h < end
}

/**
 * Oxygen desaturation while asleep.
 * AASM scores a desaturation at a >=3% drop; an ODI above 5/hour is the usual
 * threshold for further assessment. We cannot compute a true per-hour index from
 * spot readings, so we report the RATE OF LOW NIGHT READINGS and say so.
 */
export function nocturnalDesaturation(ctx: ClinicalContext, nowMs: number): DiseaseSignal | null {
  const nights = ctx.spo2.filter((s) => within(s, nowMs, 14) && isNight(s.at))
  if (nights.length < 10) return null
  const low = nights.filter((s) => s.v < 90)
  const share = low.length / nights.length
  if (share < 0.15) return null
  const days = new Set(low.map((s) => new Date(s.at).toDateString())).size
  if (days < 3) return null
  return {
    code: 'signal_nocturnal_desat',
    pattern: `Blood oxygen fell below 90% in ${low.length} of ${nights.length} night readings, across ${days} different nights.`,
    association: 'Repeated overnight dips in oxygen are commonly associated with sleep-disordered breathing, including obstructive sleep apnoea. They can also follow from heart or lung conditions already being treated.',
    action: 'Worth raising with the physician, who may arrange a sleep study. Not something to act on at home.',
    severity: share >= 0.3 ? 'warning' : 'info',
    basis: 'guideline',
    source: 'AASM scoring: desaturation at >=3%, ODI >5/h prompts assessment. Spot readings cannot produce a true ODI, so this reports the share of low night readings instead.',
    evidence: { nightReadings: nights.length, below90: low.length, nights: days, share: round(share, 2) },
  }
}

/**
 * Resting heart rate drifting upward over weeks.
 * A sustained rise in resting HR is a non-specific but real marker of
 * deconditioning, anaemia, thyroid disease, infection or heart failure.
 */
export function restingHrDrift(ctx: ClinicalContext, nowMs: number): DiseaseSignal | null {
  const recent = ctx.hr.filter((s) => within(s, nowMs, 7)).map((s) => s.v)
  const baseline = ctx.hr
    .filter((s) => !within(s, nowMs, 14) && within(s, nowMs, 42))
    .map((s) => s.v)
  if (recent.length < 10 || baseline.length < 20) return null
  const r = mean(recent), b = mean(baseline)
  const rise = r - b
  if (rise < 8) return null
  return {
    code: 'signal_resting_hr_drift',
    pattern: `Average heart rate over the last week is ${round(r)} bpm, against ${round(b)} bpm in the four weeks before that, a rise of ${round(rise)} bpm.`,
    association: 'A sustained rise in resting heart rate is non-specific. It is commonly associated with infection, anaemia, thyroid changes, deconditioning, pain, or worsening heart failure.',
    action: 'Mention the trend at the next appointment. If it comes with breathlessness, swelling or fever, seek advice sooner.',
    severity: rise >= 15 ? 'warning' : 'info',
    basis: 'internal',
    source: 'Prevelet default. The 8 and 15 bpm steps are chosen conservatively and are NOT from a published guideline.',
    evidence: { recentMean: round(r), baselineMean: round(b), rise: round(rise), recentN: recent.length, baselineN: baseline.length },
  }
}

/**
 * Blood pressure persistently above target across many readings.
 * Distinct from the single-reading hypertension rules: this is about control.
 */
export function bpControlDrift(ctx: ClinicalContext, nowMs: number): DiseaseSignal | null {
  const rs = ctx.bp.filter((s) => within(s, nowMs, 21))
  if (rs.length < 8) return null
  // With diabetes the target tightens to 130/80, per the cross-condition rule.
  const dm = ctx.profile.has_diabetes
  const sysTarget = dm ? 130 : 140
  const diaTarget = dm ? 80 : 90
  const above = rs.filter((s) => s.sys >= sysTarget || s.dia >= diaTarget)
  const share = above.length / rs.length
  if (share < 0.5) return null
  return {
    code: 'signal_bp_uncontrolled',
    pattern: `${above.length} of the last ${rs.length} blood-pressure readings were at or above ${sysTarget}/${diaTarget}, over three weeks.`,
    association: ctx.profile.has_hypertension
      ? 'Blood pressure is sitting above target most of the time, which suggests the current treatment is not holding it.'
      : 'Readings persistently above target are how hypertension is usually identified, though a diagnosis needs confirmation by a clinician.',
    action: 'Bring these readings to the physician. Do not change any medication without being told to.',
    severity: share >= 0.75 ? 'warning' : 'info',
    basis: 'guideline',
    source: dm
      ? 'Clinical Layer doc: with diabetes and hypertension together the target is <130/80, no elderly relaxation.'
      : 'Clinical Layer doc: general hypertension target <140/90.',
    evidence: { readings: rs.length, aboveTarget: above.length, share: round(share, 2), sysTarget, diaTarget },
  }
}

/**
 * Temperature and heart rate rising together — the classic early infection
 * pattern, and the one a family most often misses in a frail elder.
 */
export function infectionPattern(ctx: ClinicalContext, nowMs: number): DiseaseSignal | null {
  const t = ctx.temp.filter((s) => within(s, nowMs, 2))
  const h = ctx.hr.filter((s) => within(s, nowMs, 2))
  if (!t.length || h.length < 4) return null
  const peak = Math.max(...t.map((s) => s.v))
  if (peak < 37.8) return null
  const recentHr = mean(h.slice(0, Math.min(8, h.length)).map((s) => s.v))
  const older = ctx.hr.filter((s) => !within(s, nowMs, 3) && within(s, nowMs, 21)).map((s) => s.v)
  if (older.length < 10) return null
  const rise = recentHr - mean(older)
  if (rise < 10) return null
  return {
    code: 'signal_infection_pattern',
    pattern: `Temperature reached ${round(peak)}C in the last two days while heart rate rose about ${round(rise)} bpm above this person's usual.`,
    association: 'Fever together with a raised heart rate is the common early pattern of an infection. In older adults an infection can present this way before any other symptom appears.',
    action: 'Contact the physician today. Watch for confusion, reduced urine output or breathlessness, which need urgent care.',
    severity: 'warning',
    basis: 'guideline',
    source: 'NEWS2 scores temperature >38.0C and heart rate >90 bpm independently; this reports the combination as an early pattern.',
    evidence: { peakTempC: round(peak), hrRise: round(rise), recentHrMean: round(recentHr) },
  }
}

/**
 * Heart-failure decompensation: the "Rule of 2" weight gain, corroborated.
 * Weight alone already alerts elsewhere; this adds the corroborating signals
 * that distinguish fluid retention from a heavy meal.
 */
export function hfDecompensation(ctx: ClinicalContext, nowMs: number): DiseaseSignal | null {
  const ws = ctx.weights.filter((w) => within(w, nowMs, 4))
  if (ws.length < 2) return null
  const gain = ws[0].kg - Math.min(...ws.map((w) => w.kg))
  if (gain < 2) return null
  const spo2Recent = ctx.spo2.filter((s) => within(s, nowMs, 3)).map((s) => s.v)
  const hrRecent = ctx.hr.filter((s) => within(s, nowMs, 3)).map((s) => s.v)
  const corroborating: string[] = []
  if (spo2Recent.length && mean(spo2Recent) < 94) corroborating.push('oxygen lower than usual')
  if (hrRecent.length && mean(hrRecent) > 90) corroborating.push('heart rate raised')
  if (!corroborating.length) return null
  return {
    code: 'signal_hf_decompensation',
    pattern: `Weight rose ${round(gain)} kg within about three days, alongside ${corroborating.join(' and ')}.`,
    association: ctx.profile.has_heart_failure
      ? 'Rapid weight gain with these signs is the usual way fluid retention in heart failure shows itself before breathlessness starts.'
      : 'Rapid weight gain with these signs can indicate fluid retention, which has several causes including heart and kidney conditions.',
    action: 'Contact the physician today. This is the point at which a treatment adjustment usually prevents an admission.',
    severity: 'urgent',
    basis: 'guideline',
    source: 'Clinical Layer doc: heart-failure Rule of 2, more than 2 kg in 3 days.',
    evidence: { weightGainKg: round(gain), corroborating: corroborating.join(', ') },
  }
}

/**
 * Glycaemic control slipping: the recent average is drifting above the
 * post-meal target and the trend is upward.
 */
export function glycaemicDrift(ctx: ClinicalContext, nowMs: number): DiseaseSignal | null {
  if (!ctx.profile.has_diabetes) return null
  const recent = ctx.glucoseMmol.filter((s) => within(s, nowMs, 14)).map((s) => s.v)
  const prior = ctx.glucoseMmol
    .filter((s) => !within(s, nowMs, 14) && within(s, nowMs, 42)).map((s) => s.v)
  if (recent.length < 14 || prior.length < 14) return null
  const r = mean(recent), p = mean(prior)
  if (r < 10 || r - p < 1.5) return null
  return {
    code: 'signal_glycaemic_drift',
    pattern: `Average glucose over the last two weeks is ${round(r)} mmol/L, up from ${round(p)} mmol/L in the month before.`,
    association: 'A rising average suggests glucose control is slipping. Common reasons include an infection, a medication change, weight change, or the condition progressing.',
    action: 'Share the trend with the physician. Do not adjust any diabetes medication without being told to.',
    severity: r >= 13.9 ? 'warning' : 'info',
    basis: 'guideline',
    source: 'Clinical Layer doc: post-meal target <10.0 mmol/L; 10.1-13.9 is the mild-hyperglycaemia band.',
    evidence: { recentMean: round(r), priorMean: round(p), rise: round(r - p), recentN: recent.length },
  }
}

const DETECTORS = [
  nocturnalDesaturation, restingHrDrift, bpControlDrift,
  infectionPattern, hfDecompensation, glycaemicDrift,
] as const

const SEV_RANK: Record<Severity, number> = { info: 0, warning: 1, urgent: 2, emergency: 3 }

/**
 * Run every detector. Returns only patterns the data actually supports; an
 * empty array is the normal and expected result for a stable patient.
 */
export function detectDiseaseSignals(ctx: ClinicalContext, now = Date.now()): DiseaseSignal[] {
  const out: DiseaseSignal[] = []
  for (const d of DETECTORS) {
    try {
      const s = d(ctx, now)
      if (s) out.push(s)
    } catch { /* one bad detector must never take the others down */ }
  }
  return out.sort((a, b) => SEV_RANK[b.severity] - SEV_RANK[a.severity])
}
