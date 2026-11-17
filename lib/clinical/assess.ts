import { ClinicalAlert, ClinicalContext } from './types'
import { evaluateDiabetes } from './evaluators/diabetes'
import { evaluateHypertension } from './evaluators/hypertension'
import { evaluateDementia } from './evaluators/dementia'
import { evaluateHeartFailure } from './evaluators/heartFailure'
import { evaluateCkd } from './evaluators/ckd'
import { evaluatePolypharmacy } from './evaluators/polypharmacy'
import { evaluateGeneral } from './evaluators/general'
import { evaluateNews2 } from './evaluators/news2'
import { evaluatePostDischarge, computeReadmissionRisk, postDischargePhase } from './readmission'
import { applyCrossConditionOverrides } from './crossCondition'
import { computeTier, TierResult } from './tier'
import { computeCareTier, CareTierResult } from './careTier'
import { News2Result } from './news2'

export interface ClinicalAssessment {
  alerts: ClinicalAlert[]
  news2: News2Result
  tier: TierResult
  careTier: CareTierResult
  readmission: ReturnType<typeof computeReadmissionRisk>
  phase: ReturnType<typeof postDischargePhase>
  boosters: string[]
}

const SEV_RANK = { info: 0, warning: 1, urgent: 2, emergency: 3 } as const

/**
 * Master clinical assessment. Runs every condition module, applies the
 * cross-condition override layer (§7), dedups, then scores the risk tier (§9)
 * and re-admission risk (§8).
 *
 * @param priorBoosters booster keys from events in the last 7 days (from DB)
 */
export function assessPatient(ctx: ClinicalContext, priorBoosters: string[] = []): ClinicalAssessment {
  // 0) NEWS2 substrate (§1) — the cross-condition deterioration base layer
  const { result: news2, alerts: news2Alerts } = evaluateNews2(ctx)

  // 1) Per-condition modules (override/modifier layers on top of NEWS2)
  let alerts: ClinicalAlert[] = [
    ...news2Alerts,
    ...evaluateDiabetes(ctx),
    ...evaluateHypertension(ctx),
    ...evaluateDementia(ctx),
    ...evaluateHeartFailure(ctx),
    ...evaluateCkd(ctx),
    ...evaluatePolypharmacy(ctx),
    ...evaluateGeneral(ctx),
    ...evaluatePostDischarge(ctx),
  ]

  // 2) Cross-condition override layer (§7 post-processing)
  alerts = applyCrossConditionOverrides(ctx, alerts)

  // 3) Dedup: keep the highest-severity instance of each code
  const byCode = new Map<string, ClinicalAlert>()
  for (const al of alerts) {
    const prev = byCode.get(al.code)
    if (!prev || SEV_RANK[al.severity] > SEV_RANK[prev.severity]) byCode.set(al.code, al)
  }
  alerts = [...byCode.values()].sort((x, y) => SEV_RANK[y.severity] - SEV_RANK[x.severity])

  // 4) Boosters: from this assessment's alerts + the NEWS2 band + rolling-window events
  const freshBoosters = alerts.map((al) => al.booster).filter((b): b is string => Boolean(b))
  const news2Booster = news2.band === 'high' ? ['news2High'] : news2.band === 'medium' ? ['news2Medium'] : []
  const boosters = [...new Set([...freshBoosters, ...news2Booster, ...priorBoosters])]

  // 5) Risk tier (§9) + re-admission (§8) + care tier (Layer 2)
  const tier = computeTier(ctx, boosters)
  const readmission = computeReadmissionRisk(ctx)
  const phase = postDischargePhase(ctx)
  const careTier = computeCareTier(ctx, { unstable: boosters.length > 0 || tier.tier === 3 })

  return { alerts, news2, tier, careTier, readmission, phase, boosters }
}
