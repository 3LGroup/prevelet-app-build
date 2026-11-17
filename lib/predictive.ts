/**
 * Predictive analytics engine.
 *
 * A transparent, rule-based model (not a black box) that turns recent
 * monitoring data into forward-looking risk signals:
 *   - Fall-risk prediction
 *   - Health-risk prediction
 *   - Behavioral-pattern analysis
 *   - Mobility analysis
 *   - Inactivity detection
 *   - Risk classification (High / Medium / Low)
 *   - Predictive alert generation
 *
 * Pure function over data so it's easy to test and to swap for an ML model
 * later behind the same PredictiveAnalysis shape.
 */
import type {
  Patient, BraceletReading, GlucoseReading, PatientEvent, CheckIn, AlertSeverity,
} from '../types/database'
import { calculateAge } from './risk-engine'
import { glucoseStatus } from './glucose'
import { t } from './i18n'
import { hasMemoryDifficulty } from './cognition'

export type RiskLevel = 'low' | 'medium' | 'high'

export interface PredictiveAnalysis {
  fallRisk: { level: RiskLevel; score: number; factors: string[] }
  healthRisk: { level: RiskLevel; score: number; factors: string[] }
  mobility: { trend: 'declining' | 'stable' | 'improving' | 'limited' | 'insufficient'; avgSteps: number | null; note: string }
  behavior: { notes: string[] }
  inactivity: { inactiveMinutes: number | null; flagged: boolean }
  overall: RiskLevel
  predictiveAlerts: { severity: AlertSeverity; reason: string }[]
}

export interface PredictiveInput {
  patient: Patient
  readings: BraceletReading[]      // recent bracelet readings (any order)
  glucose?: GlucoseReading[]
  events?: PatientEvent[]
  checkIns?: CheckIn[]
  now?: number                     // for deterministic testing
}

const levelFromScore = (s: number): RiskLevel => (s >= 6 ? 'high' : s >= 3 ? 'medium' : 'low')
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

function sortedByTime(readings: BraceletReading[]): BraceletReading[] {
  return [...readings].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
}

export function analyzePatient(input: PredictiveInput): PredictiveAnalysis {
  const { patient, readings, glucose = [], events = [], checkIns = [] } = input
  const now = input.now ?? Date.now()
  const ordered = sortedByTime(readings)
  const age = calculateAge(patient.date_of_birth)

  // ---- Mobility analysis ----
  const stepValues = ordered.map((r) => r.steps).filter((s): s is number => s != null)
  const avgSteps = stepValues.length ? Math.round(avg(stepValues)) : null
  // Too few readings is "not enough data" — never "stable" (File 06: stale
  // or missing data is insufficient, not reassurance).
  let mobilityTrend: PredictiveAnalysis['mobility']['trend'] = stepValues.length >= 4 ? 'stable' : 'insufficient'
  let mobilityNote = stepValues.length >= 4 ? t('common.predActivitySteady') : t('common.predNotEnoughData')
  if (patient.mobility_status === 'bedbound' || patient.mobility_status === 'wheelchair') {
    mobilityTrend = 'limited'
    mobilityNote = t('common.predLimitedMobility')
  } else if (stepValues.length >= 4) {
    const half = Math.floor(stepValues.length / 2)
    const older = avg(stepValues.slice(0, half))
    const recent = avg(stepValues.slice(half))
    if (recent < older * 0.7) { mobilityTrend = 'declining'; mobilityNote = t('common.predMovementDown') }
    else if (recent > older * 1.3) { mobilityTrend = 'improving'; mobilityNote = t('common.predMovementUp') }
  }

  // ---- Inactivity detection ----
  const lastMoving = [...ordered].reverse().find((r) => r.activity === 'moving')
  const hour = new Date(now).getHours()
  const isDaytime = hour >= 8 && hour < 22
  let inactiveMinutes: number | null = null
  if (ordered.length > 0) {
    const ref = lastMoving ? new Date(lastMoving.timestamp).getTime() : new Date(ordered[0].timestamp).getTime()
    inactiveMinutes = Math.round((now - ref) / 60000)
  }
  const inactivityFlagged = isDaytime && inactiveMinutes != null && inactiveMinutes >= 180 // 3h no movement during the day

  // ---- Behavioral patterns ----
  const behavior: string[] = []
  const sleepVals = ordered.map((r) => r.sleep_minutes).filter((s): s is number => s != null)
  if (sleepVals.length) {
    const sAvg = avg(sleepVals)
    if (sAvg < 360) behavior.push(t('common.predSleepUnder6'))
    else if (sAvg > 600) behavior.push(t('common.predSleepOver10'))
  }
  const idleShare = ordered.length ? ordered.filter((r) => r.activity === 'idle').length / ordered.length : 0
  if (idleShare > 0.7) behavior.push(t('common.predMostlySedentary'))
  const completedCheckins = checkIns.filter((c) => c.status === 'completed').length
  if (checkIns.length && completedCheckins / checkIns.length < 0.5) behavior.push(t('common.predMissingCheckins'))
  if (behavior.length === 0) behavior.push(ordered.length ? t('common.predNoBehaviorChanges') : t('common.predNotEnoughData'))

  // ---- Fall-risk prediction ----
  // Each factor is kept twice: English for the alert `reason` written to the
  // database below, and in the app language for the Insights card.
  const fallFactors: string[] = []
  const fallFactorsShown: string[] = []
  const addFall = (en: string, shown: string) => { fallFactors.push(en); fallFactorsShown.push(shown) }
  let fallScore = 0
  if (patient.mobility_status === 'bedbound') { fallScore += 1 }
  else if (patient.mobility_status === 'wheelchair') { fallScore += 2; addFall('Uses a wheelchair', t('common.predUsesWheelchair')) }
  if (age != null && age >= 80) { fallScore += 2; addFall('Age 80+', t('common.predAge80')) }
  else if (age != null && age >= 70) { fallScore += 1 }
  const recentFalls = events.filter((e) => /fall/.test(e.event_type)).length
  if (recentFalls > 0) { fallScore += Math.min(3, recentFalls * 2); addFall(`${recentFalls} recent fall event(s)`, t('common.predRecentFalls', { n: recentFalls })) }
  if (patient.blood_thinner) { fallScore += 1; addFall('On blood thinners (injury risk)', t('common.predBloodThinners')) }
  if (mobilityTrend === 'declining') { fallScore += 2; addFall('Declining mobility', t('common.predDecliningMobility')) }
  const nightMoving = ordered.some((r) => {
    const h = new Date(r.timestamp).getHours(); return (h >= 0 && h < 5) && r.activity === 'moving'
  })
  if (nightMoving) { fallScore += 1; addFall('Active at night (wandering risk)', t('common.predActiveAtNight')) }
  const lowBP = ordered.some((r) => r.systolic != null && r.systolic < 95)
  if (lowBP) { fallScore += 1; addFall('Low blood-pressure episodes (dizziness risk)', t('common.predLowBpEpisodes')) }
  if (hasMemoryDifficulty(patient.cognitive_status)) { fallScore += 1; addFall('Cognitive impairment', t('common.predCognitiveImpairment')) }
  const fallRisk = { level: levelFromScore(fallScore), score: fallScore, factors: fallFactorsShown }

  // ---- Health-risk prediction ----
  const healthFactors: string[] = []
  const healthFactorsShown: string[] = []
  const addHealth = (en: string, shown: string) => { healthFactors.push(en); healthFactorsShown.push(shown) }
  let healthScore = 0
  const abnormalHr = ordered.filter((r) => r.heart_rate != null && (r.heart_rate < 50 || r.heart_rate > 100)).length
  if (abnormalHr >= 3) { healthScore += 2; addHealth('Repeated abnormal heart rate', t('common.predAbnormalHr')) }
  const abnormalBp = ordered.filter((r) => r.systolic != null && (r.systolic >= 140 || r.systolic < 90)).length
  if (abnormalBp >= 3) { healthScore += 2; addHealth('Repeated abnormal blood pressure', t('common.predAbnormalBp')) }
  const lowSpo2 = ordered.filter((r) => r.spo2 != null && r.spo2 < 94).length
  if (lowSpo2 >= 2) { healthScore += 2; addHealth('Low blood-oxygen readings', t('common.predLowSpo2')) }
  const feverish = ordered.filter((r) => r.body_temperature != null && r.body_temperature >= 38).length
  if (feverish >= 2) { healthScore += 1; addHealth('Elevated temperature', t('common.predElevatedTemp')) }
  const outOfRangeGlucose = glucose.filter((g) => glucoseStatus(g.value_mgdl) !== 'in_range').length
  if (glucose.length && outOfRangeGlucose / glucose.length > 0.4) { healthScore += 2; addHealth('Frequent out-of-range glucose', t('common.predGlucoseOutOfRange')) }
  const recentAcuteEvents = events.filter((e) => /admission|ed_visit/.test(e.event_type)).length
  if (recentAcuteEvents > 0) { healthScore += 2; addHealth('Recent hospital/ED event', t('common.predRecentHospital')) }
  if ((patient.monitoring_tier || 1) >= 3) { healthScore += 1; addHealth('Currently on daily monitoring', t('common.predDailyMonitoring')) }
  const healthRisk = { level: levelFromScore(healthScore), score: healthScore, factors: healthFactorsShown }

  // ---- Overall classification ----
  const rank = { low: 0, medium: 1, high: 2 }
  const overall: RiskLevel = (['low', 'medium', 'high'] as RiskLevel[])[
    Math.max(rank[fallRisk.level], rank[healthRisk.level])
  ]

  // ---- Predictive alert generation ----
  // The reason is stored in the alerts table, so it stays English.
  const predictiveAlerts: PredictiveAnalysis['predictiveAlerts'] = []
  if (fallRisk.level === 'high') predictiveAlerts.push({ severity: 'medium', reason: `Elevated fall risk: ${fallFactors.slice(0, 2).join(', ') || 'multiple factors'}` })
  if (healthRisk.level === 'high') predictiveAlerts.push({ severity: 'medium', reason: `Rising health risk: ${healthFactors.slice(0, 2).join(', ') || 'vital-sign trends'}` })
  if (inactivityFlagged) predictiveAlerts.push({ severity: 'medium', reason: `Prolonged inactivity: no movement for ~${Math.floor((inactiveMinutes || 0) / 60)}h` })

  return {
    fallRisk,
    healthRisk,
    mobility: { trend: mobilityTrend, avgSteps, note: mobilityNote },
    behavior: { notes: behavior },
    inactivity: { inactiveMinutes, flagged: inactivityFlagged },
    overall,
    predictiveAlerts,
  }
}
