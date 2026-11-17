import { ClinicalContext } from './types'
import { TIER_BANDS, TIER_BASELINE, TIER_BOOSTERS } from './thresholds'
import { effectiveStage } from './evaluators/ckd'

export interface TierResult {
  score: number
  tier: 1 | 2 | 3                 // 1 GREEN, 2 AMBER, 3 RED
  label: 'GREEN' | 'AMBER' | 'RED'
  baseline: number
  boosters: number
  breakdown: { key: string; points: number }[]
}

const STAGE_ORDER = ['1', '2', '3a', '3b', '4', '5']

/**
 * §9 Risk-tier engine. Baseline from chronic condition flags + demographics,
 * plus event boosters active within the last 7 days.
 * @param activeBoosters booster keys observed in the rolling window (from alerts/events)
 */
export function computeTier(ctx: ClinicalContext, activeBoosters: string[]): TierResult {
  const p = ctx.profile
  const breakdown: { key: string; points: number }[] = []
  const add = (key: string, points: number) => { if (points) breakdown.push({ key, points }) }

  // ── Baseline ──────────────────────────────────────────────────────────────
  if (p.has_diabetes) add('diabetes', TIER_BASELINE.diabetes)
  if (p.has_hypertension) add('hypertension', TIER_BASELINE.hypertensionStage2)
  if (p.has_heart_failure) add('heart_failure', TIER_BASELINE.heartFailure)
  const stage = effectiveStage(ctx)
  if (p.has_ckd && stage && STAGE_ORDER.indexOf(stage) >= STAGE_ORDER.indexOf('3a')) add('ckd', TIER_BASELINE.ckdStage3plus)
  if (p.has_dementia) add('dementia', TIER_BASELINE.dementia)
  if (ctx.meds.length >= 5) add('polypharmacy', TIER_BASELINE.polypharmacy)
  if (ctx.age != null && ctx.age >= 85) add('age85plus', TIER_BASELINE.age85plus)
  else if (ctx.age != null && ctx.age >= 75) add('age75to84', TIER_BASELINE.age75to84)
  if (p.lives_alone) add('lives_alone', TIER_BASELINE.livesAlone)
  if (p.post_discharge_active) add('post_discharge', TIER_BASELINE.postDischarge)
  const baseline = breakdown.reduce((s, b) => s + b.points, 0)

  // ── Event boosters (active 7 days) ────────────────────────────────────────
  const boosterMap: Record<string, number> = {
    hypoEpisode: TIER_BOOSTERS.hypoEpisode, htnUrgency: TIER_BOOSTERS.htnUrgency,
    spo2Under90: TIER_BOOSTERS.spo2Under90, fallDetected: TIER_BOOSTERS.fallDetected,
    missed3Meds: TIER_BOOSTERS.missed3Meds, bpVariabilityHigh: TIER_BOOSTERS.bpVariabilityHigh,
    weightGainHf: TIER_BOOSTERS.weightGainHf, geofenceNightExit: TIER_BOOSTERS.geofenceNightExit,
    news2Medium: TIER_BOOSTERS.news2Medium, news2High: TIER_BOOSTERS.news2High,
  }
  let boosters = 0
  for (const key of new Set(activeBoosters)) {
    const pts = boosterMap[key]
    if (pts) { add(`event:${key}`, pts); boosters += pts }
  }

  const score = baseline + boosters
  const tier: 1 | 2 | 3 = score >= TIER_BANDS.red ? 3 : score >= TIER_BANDS.amber ? 2 : 1
  return { score, tier, label: tier === 3 ? 'RED' : tier === 2 ? 'AMBER' : 'GREEN', baseline, boosters, breakdown }
}
