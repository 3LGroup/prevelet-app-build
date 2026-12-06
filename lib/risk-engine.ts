/**
 * Prevelet Monitoring Tier System
 *
 * This module implements the monitoring tier calculation based on:
 * - 4 Core Risk Domains (baseline scoring, 0-2 points each)
 * - Dynamic Event Boosters (with expiration)
 * - Trend Modifiers (7-day window)
 * - Caregiver Safety Override
 *
 * Monitoring Tiers:
 * - Tier 1: Weekly monitoring (stable, low complexity)
 * - Tier 2: Every 48 hours (moderate complexity)
 * - Tier 3: Daily monitoring (high complexity or recent events)
 */

import type {
  Patient,
  PatientEvent,
  PatientEventType,
  Medication,
  CheckIn,
  CheckInResponse,
  BraceletReading,
  AlertSeverity,
  RiskTier,
  MonitoringTier,
} from '../types/database'
import { t } from './i18n'
import { hasMemoryDifficulty } from './cognition'

// ============================================
// EVENT CONFIGURATION
// ============================================

export const EVENT_CONFIG: Record<PatientEventType, { points: number; durationDays: number }> = {
  hospital_admission: { points: 3, durationDays: 30 },
  ed_visit: { points: 2, durationDays: 14 },
  fall_no_injury: { points: 2, durationDays: 21 },
  fall_with_injury: { points: 3, durationDays: 30 },
  caregiver_concern: { points: 2, durationDays: 7 },
  moderate_symptom: { points: 1, durationDays: 3 },
}

// ============================================
// HELPER FUNCTIONS
// ============================================

/**
 * Check if there are active (non-expired) events of given types
 */
export function hasActiveEvents(events: PatientEvent[], types: PatientEventType[]): boolean {
  const now = new Date()
  return events.some(
    (e) => types.includes(e.event_type) && new Date(e.expires_at) > now
  )
}

/**
 * Count active events of given types
 */
export function countActiveEvents(events: PatientEvent[], types: PatientEventType[]): number {
  const now = new Date()
  return events.filter(
    (e) => types.includes(e.event_type) && new Date(e.expires_at) > now
  ).length
}

/**
 * Check if there's an event of given type within the last N days
 * (regardless of expiration - for historical checking)
 */
export function hasEventInDays(
  events: PatientEvent[],
  type: PatientEventType,
  days: number
): boolean {
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - days)
  return events.some(
    (e) => e.event_type === type && new Date(e.created_at) >= cutoff
  )
}

/**
 * Get check-ins from the last N days
 */
export function getCheckInsInDays(checkIns: CheckIn[], days: number): CheckIn[] {
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - days)
  return checkIns.filter((c) => new Date(c.created_at) >= cutoff)
}

/**
 * Calculate age from date of birth
 */
export function calculateAge(dateOfBirth: string | null): number | null {
  if (!dateOfBirth) return null
  const today = new Date()
  const birthDate = new Date(dateOfBirth)
  let age = today.getFullYear() - birthDate.getFullYear()
  const monthDiff = today.getMonth() - birthDate.getMonth()
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age--
  }
  return age
}

// ============================================
// CORE DOMAIN SCORING (0-2 points each)
// ============================================

/**
 * Domain A: Medical Complexity
 * - 0: 0-1 chronic conditions, no recent admissions/ED
 * - 1: ≥2 chronic conditions OR ED visit in last 30 days
 * - 2: Hospital admission in last 90 days
 */
export function scoreMedicalComplexity(
  patient: Patient,
  events: PatientEvent[]
): number {
  const chronicCount = patient.chronic_illnesses?.length || 0
  const hasRecentAdmission = hasEventInDays(events, 'hospital_admission', 90)
  const hasRecentED = hasEventInDays(events, 'ed_visit', 30)

  if (hasRecentAdmission) return 2
  if (chronicCount >= 2 || hasRecentED) return 1
  return 0
}

/**
 * Domain B: Functional Status
 * ADL is derived from mobility_status:
 * - walks → independent
 * - wheelchair/bedbound → dependent
 *
 * Scoring:
 * - 0: Independent in ADLs
 * - 1: Mobility aid OR single fall
 * - 2: ADL dependent OR recurrent falls
 */
export function scoreFunctionalStatus(
  patient: Patient,
  events: PatientEvent[]
): number {
  const fallTypes: PatientEventType[] = ['fall_no_injury', 'fall_with_injury']
  const hasFalls = hasActiveEvents(events, fallTypes)
  const fallCount = countActiveEvents(events, fallTypes)
  const hasRecurrentFalls = fallCount >= 2

  // ADL derived from mobility: walks = independent, otherwise dependent
  const isADLDependent =
    patient.mobility_status === 'wheelchair' ||
    patient.mobility_status === 'bedbound'

  if (isADLDependent || hasRecurrentFalls) return 2
  if (patient.mobility_status !== 'walks' || hasFalls) return 1
  return 0
}

/**
 * Domain C: Medication Burden
 * - 0: <5 medications
 * - 1: ≥5 medications
 * - 2: High-risk medication present (is_critical)
 */
export function scoreMedicationBurden(medications: Medication[]): number {
  const hasHighRisk = medications.some((m) => m.is_critical)
  if (hasHighRisk) return 2
  if (medications.length >= 5) return 1
  return 0
}

/**
 * Domain D: Instability Signals
 * - 0: Baseline stable
 * - 1: New mild symptom
 * - 2: Repeated symptoms OR caregiver concern
 */
export function scoreInstabilitySignals(events: PatientEvent[]): number {
  const hasCaregiverConcern = hasActiveEvents(events, ['caregiver_concern'])
  const symptomCount = countActiveEvents(events, ['moderate_symptom'])
  const hasRepeatedSymptoms = symptomCount >= 2

  if (hasRepeatedSymptoms || hasCaregiverConcern) return 2
  if (symptomCount >= 1) return 1
  return 0
}

// ============================================
// EVENT BOOSTERS
// ============================================

/**
 * Calculate total points from active (non-expired) events
 */
export function calculateActiveBoosterPoints(events: PatientEvent[]): number {
  const now = new Date()
  return events
    .filter((e) => new Date(e.expires_at) > now)
    .reduce((sum, e) => sum + e.points, 0)
}

/**
 * Get expiration date for an event type
 */
export function getEventExpiration(eventType: PatientEventType): Date {
  const config = EVENT_CONFIG[eventType]
  const expiration = new Date()
  expiration.setDate(expiration.getDate() + config.durationDays)
  return expiration
}

// ============================================
// TREND MODIFIER
// ============================================

/**
 * Determine if a check-in response indicates "worsening"
 * A check-in is considered worsening if patient answered "Yes" to
 * any medium or high severity questions
 */
function isWorseningCheckIn(
  checkIn: CheckIn,
  responses: CheckInResponse[]
): boolean {
  const checkInResponses = responses.filter((r) => r.check_in_id === checkIn.id)
  return checkInResponses.some(
    (r) => r.answer === true && (r.severity === 'medium' || r.severity === 'high')
  )
}

/**
 * Check for consecutive worsening check-ins
 */
function hasConsecutiveWorsening(
  checkIns: CheckIn[],
  responses: CheckInResponse[],
  requiredCount: number
): boolean {
  // Sort by date descending (most recent first)
  const sorted = [...checkIns]
    .filter((c) => c.status === 'completed')
    .sort((a, b) => new Date(b.completed_at!).getTime() - new Date(a.completed_at!).getTime())

  let consecutiveWorsening = 0
  for (const checkIn of sorted) {
    if (isWorseningCheckIn(checkIn, responses)) {
      consecutiveWorsening++
      if (consecutiveWorsening >= requiredCount) return true
    } else {
      break // Streak broken
    }
  }
  return false
}

/**
 * Check if patient has been stable for 7 consecutive days
 * Stable = no worsening check-ins and all check-ins completed
 */
function isStableFor7Days(
  checkIns: CheckIn[],
  responses: CheckInResponse[]
): boolean {
  const recentCheckIns = getCheckInsInDays(checkIns, 7)
  if (recentCheckIns.length === 0) return false

  // All check-ins must be completed and non-worsening
  return recentCheckIns.every(
    (c) => c.status === 'completed' && !isWorseningCheckIn(c, responses)
  )
}

/**
 * Calculate trend modifier based on check-in history
 * - +1 if ≥2 consecutive worsening check-ins
 * - -1 if stable for 7 consecutive days
 * - 0 otherwise
 */
export function calculateTrendModifier(
  checkIns: CheckIn[],
  responses: CheckInResponse[]
): number {
  const recentCheckIns = getCheckInsInDays(checkIns, 7)

  // +1 if ≥2 consecutive worsening
  if (hasConsecutiveWorsening(recentCheckIns, responses, 2)) {
    return 1
  }

  // -1 if stable for 7 consecutive days
  if (isStableFor7Days(recentCheckIns, responses)) {
    return -1
  }

  return 0
}

// ============================================
// MONITORING TIER CALCULATION
// ============================================

export interface TierCalculationInput {
  patient: Patient
  events: PatientEvent[]
  medications: Medication[]
  checkIns: CheckIn[]
  checkInResponses: CheckInResponse[]
}

export interface TierCalculationResult {
  tier: MonitoringTier
  totalScore: number
  baselineScore: number
  boosterPoints: number
  trendModifier: number
  breakdown: {
    medicalComplexity: number
    functionalStatus: number
    medicationBurden: number
    instabilitySignals: number
  }
  reason?: string
}

/**
 * Main function to calculate monitoring tier
 */
export function calculateMonitoringTier(
  input: TierCalculationInput
): TierCalculationResult {
  const { patient, events, medications, checkIns, checkInResponses } = input

  // Check caregiver override first - supersedes all calculations
  if (
    patient.caregiver_override &&
    patient.caregiver_override_until &&
    new Date(patient.caregiver_override_until) > new Date()
  ) {
    return {
      tier: 3,
      totalScore: 999, // Indicates override
      baselineScore: 0,
      boosterPoints: 0,
      trendModifier: 0,
      breakdown: {
        medicalComplexity: 0,
        functionalStatus: 0,
        medicationBurden: 0,
        instabilitySignals: 0,
      },
      reason: 'Caregiver safety override active',
    }
  }

  // Calculate baseline from 4 domains (0-8 max)
  const breakdown = {
    medicalComplexity: scoreMedicalComplexity(patient, events),
    functionalStatus: scoreFunctionalStatus(patient, events),
    medicationBurden: scoreMedicationBurden(medications),
    instabilitySignals: scoreInstabilitySignals(events),
  }

  const baselineScore =
    breakdown.medicalComplexity +
    breakdown.functionalStatus +
    breakdown.medicationBurden +
    breakdown.instabilitySignals

  // Add active boosters
  const boosterPoints = calculateActiveBoosterPoints(events)

  // Apply trend modifier
  const trendModifier = calculateTrendModifier(checkIns, checkInResponses)

  // Total score (floor at 0)
  const totalScore = Math.max(0, baselineScore + boosterPoints + trendModifier)

  // Determine tier (capped at 3)
  let tier: MonitoringTier
  if (totalScore >= 6) {
    tier = 3
  } else if (totalScore >= 3) {
    tier = 2
  } else {
    tier = 1
  }

  return {
    tier,
    totalScore,
    baselineScore,
    boosterPoints,
    trendModifier,
    breakdown,
  }
}

// ============================================
// CHECK-IN FREQUENCY
// ============================================

/**
 * Get check-in frequency in days based on monitoring tier
 */
export function getCheckInDays(tier: MonitoringTier): number {
  switch (tier) {
    case 3:
      return 1 // Daily
    case 2:
      return 2 // Every 48 hours
    case 1:
    default:
      return 7 // Weekly
  }
}

/**
 * Get check-in frequency label
 */
export function getCheckInFrequencyLabel(tier: MonitoringTier): string {
  switch (tier) {
    case 3:
      return t('common.tierDaily')
    case 2:
      return t('common.every48Hours')
    case 1:
    default:
      return t('common.tierWeekly')
  }
}

// ============================================
// LEGACY SUPPORT (DEPRECATED)
// These functions are kept for backward compatibility
// during the migration period
// ============================================

/** @deprecated Use calculateMonitoringTier instead */
export interface InitialRiskInput {
  dateOfBirth: string | null
  /** Only 'wheelchair' and 'bedbound' score; a walking aid or the old assistance answer adds nothing (addendum A1, item 13: never inferred). */
  mobilityStatus: import('../types/database').MobilityStatus | null
  cognitiveStatus: 'normal' | 'impaired' | 'severe' | null
  bloodThinner: boolean
  dialysis: boolean
  chronicIllnesses: string[]
}

/** @deprecated Use calculateMonitoringTier instead */
export interface InitialRiskResult {
  score: number
  riskTier: RiskTier
  breakdown: {
    age: number
    mobility: number
    cognitive: number
    bloodThinner: number
    dialysis: number
    chronicIllnesses: number
  }
}

// Helper to normalize illness names
const normalizeIllnessName = (name: string): string => {
  return name
    .toLowerCase()
    .replace(/['']/g, '')
    .replace(/[\s-]+/g, '_')
    .trim()
}

const HIGH_RISK_CONDITIONS = ['heart_disease', 'stroke_history', 'dementia']
const MEDIUM_RISK_CONDITIONS = [
  'diabetes', 'hypertension', 'copd', 'parkinsons',
  'osteoporosis', 'cancer', 'kidney_disease',
]
const LOW_RISK_CONDITIONS = ['arthritis']

/**
 * @deprecated Use calculateMonitoringTier instead
 * This function is kept for backward compatibility during migration
 */
export function calculateInitialRisk(input: InitialRiskInput): InitialRiskResult {
  const breakdown = {
    age: 0,
    mobility: 0,
    cognitive: 0,
    bloodThinner: 0,
    dialysis: 0,
    chronicIllnesses: 0,
  }

  const age = calculateAge(input.dateOfBirth)
  if (age !== null) {
    if (age >= 85) breakdown.age = 3
    else if (age >= 75) breakdown.age = 2
    else if (age >= 65) breakdown.age = 1
  }

  switch (input.mobilityStatus) {
    case 'bedbound': breakdown.mobility = 3; break
    case 'wheelchair': breakdown.mobility = 2; break
    default: breakdown.mobility = 0
  }

  if (hasMemoryDifficulty(input.cognitiveStatus)) breakdown.cognitive = 3
  if (input.bloodThinner) breakdown.bloodThinner = 2
  if (input.dialysis) breakdown.dialysis = 2

  for (const illness of input.chronicIllnesses) {
    const normalized = normalizeIllnessName(illness)
    if (HIGH_RISK_CONDITIONS.includes(normalized)) breakdown.chronicIllnesses += 3
    else if (MEDIUM_RISK_CONDITIONS.includes(normalized)) breakdown.chronicIllnesses += 2
    else if (LOW_RISK_CONDITIONS.includes(normalized)) breakdown.chronicIllnesses += 1
    else breakdown.chronicIllnesses += 2
  }

  const score = Object.values(breakdown).reduce((a, b) => a + b, 0)
  let riskTier: RiskTier
  if (score >= 8) riskTier = 'high'
  else if (score >= 4) riskTier = 'medium'
  else riskTier = 'low'

  return { score, riskTier, breakdown }
}

/**
 * Convert legacy RiskTier to MonitoringTier
 */
export function riskTierToMonitoringTier(riskTier: RiskTier): MonitoringTier {
  switch (riskTier) {
    case 'high': return 3
    case 'medium': return 2
    case 'low':
    default: return 1
  }
}

/**
 * Convert MonitoringTier to legacy RiskTier
 */
export function monitoringTierToRiskTier(tier: MonitoringTier): RiskTier {
  switch (tier) {
    case 3: return 'high'
    case 2: return 'medium'
    case 1:
    default: return 'low'
  }
}

// ============================================
// BRACELET-BASED EVALUATION (ALERTS)
// ============================================

interface BraceletRiskContext {
  patient: Patient
  reading: BraceletReading
  hoursWithoutUpdate?: number
  missedTasksCount?: number
}

interface BraceletRiskResult {
  alerts: Array<{ severity: AlertSeverity; reason: string }>
  shouldCreateEvent: boolean
  eventType?: PatientEventType
  eventNotes?: string
}

/**
 * Evaluate bracelet reading for alerts and potential events
 * This creates alerts AND may trigger event creation for tier recalculation
 */
export function evaluateBraceletReading(
  context: BraceletRiskContext
): BraceletRiskResult {
  const { patient, reading, hoursWithoutUpdate = 0 } = context
  const alerts: BraceletRiskResult['alerts'] = []
  let shouldCreateEvent = false
  let eventType: PatientEventType | undefined
  let eventNotes: string | undefined

  // Skip evaluation for admitted patients
  if (patient.state === 'admitted') {
    return { alerts, shouldCreateEvent: false }
  }

  const patientAge = calculateAge(patient.date_of_birth)

  // Fall detection - creates event
  if (reading.fall_detected) {
    const isHighRisk = patient.blood_thinner || (patientAge ?? 0) > 80
    alerts.push({
      severity: 'high',
      reason: isHighRisk
        ? `Fall detected - patient ${patient.blood_thinner ? 'is on blood thinners' : 'is over 80'}`
        : 'Fall detected',
    })
    shouldCreateEvent = true
    eventType = patient.blood_thinner ? 'fall_with_injury' : 'fall_no_injury'
    eventNotes = 'Detected by bracelet sensor'
  }

  // Critical heart rate - creates moderate_symptom event
  if (reading.heart_rate !== null) {
    if (reading.heart_rate < 40 || reading.heart_rate > 150) {
      alerts.push({
        severity: 'high',
        reason: `Critical heart rate: ${reading.heart_rate} bpm`,
      })
      if (!shouldCreateEvent) {
        shouldCreateEvent = true
        eventType = 'moderate_symptom'
        eventNotes = `Critical heart rate: ${reading.heart_rate} bpm`
      }
    } else if (reading.heart_rate < 50 || reading.heart_rate > 100) {
      alerts.push({
        severity: 'medium',
        reason: `Abnormal heart rate: ${reading.heart_rate} bpm`,
      })
    }
  }

  // Temperature alerts
  if (reading.body_temperature !== null) {
    if (reading.body_temperature >= 39 || reading.body_temperature < 35) {
      alerts.push({
        severity: 'high',
        reason: reading.body_temperature >= 39
          ? `High fever: ${reading.body_temperature}°C`
          : `Low body temperature: ${reading.body_temperature}°C`,
      })
      if (!shouldCreateEvent) {
        shouldCreateEvent = true
        eventType = 'moderate_symptom'
        eventNotes = `Abnormal temperature: ${reading.body_temperature}°C`
      }
    } else if (reading.body_temperature >= 38) {
      alerts.push({
        severity: 'medium',
        reason: `Elevated temperature: ${reading.body_temperature}°C`,
      })
    }
  }

  // Blood pressure alerts (mmHg)
  if (reading.systolic != null && reading.diastolic != null) {
    if (reading.systolic >= 180 || reading.diastolic >= 120) {
      alerts.push({ severity: 'high', reason: `Hypertensive crisis: ${reading.systolic}/${reading.diastolic} mmHg` })
      if (!shouldCreateEvent) { shouldCreateEvent = true; eventType = 'moderate_symptom'; eventNotes = `BP ${reading.systolic}/${reading.diastolic}` }
    } else if (reading.systolic < 90 || reading.diastolic < 60) {
      alerts.push({ severity: 'high', reason: `Low blood pressure: ${reading.systolic}/${reading.diastolic} mmHg` })
    } else if (reading.systolic >= 140 || reading.diastolic >= 90) {
      alerts.push({ severity: 'medium', reason: `High blood pressure: ${reading.systolic}/${reading.diastolic} mmHg` })
    }
  }

  // Blood oxygen (SpO2)
  if (reading.spo2 != null) {
    if (reading.spo2 < 90) {
      alerts.push({ severity: 'high', reason: `Low blood oxygen: ${reading.spo2}%` })
      if (!shouldCreateEvent) { shouldCreateEvent = true; eventType = 'moderate_symptom'; eventNotes = `SpO2 ${reading.spo2}%` }
    } else if (reading.spo2 < 94) {
      alerts.push({ severity: 'medium', reason: `Below-normal blood oxygen: ${reading.spo2}%` })
    }
  }

  // No bracelet update
  if (hoursWithoutUpdate >= 2) {
    alerts.push({
      severity: 'high',
      reason: `No bracelet update for ${hoursWithoutUpdate} hours`,
    })
  } else if (hoursWithoutUpdate >= 1) {
    alerts.push({
      severity: 'medium',
      reason: `No bracelet update for ${hoursWithoutUpdate} hour(s)`,
    })
  }

  // Patient outside with cognitive impairment
  if (reading.location === 'outside' && hasMemoryDifficulty(patient.cognitive_status)) {
    alerts.push({
      severity: 'medium',
      reason: 'Patient with cognitive impairment is outside',
    })
  }

  return { alerts, shouldCreateEvent, eventType, eventNotes }
}

/**
 * Check if a bracelet reading indicates an emergency
 */
export function isEmergency(reading: BraceletReading, patient: Patient): boolean {
  if (reading.fall_detected && patient.blood_thinner) return true
  if (reading.heart_rate !== null && (reading.heart_rate < 40 || reading.heart_rate > 150)) return true
  if (reading.body_temperature !== null && (reading.body_temperature >= 40 || reading.body_temperature < 34)) return true
  return false
}

// Legacy evaluateRisk function - now calls evaluateBraceletReading
/** @deprecated Use evaluateBraceletReading and calculateMonitoringTier instead */
export function evaluateRisk(context: {
  patient: Patient
  reading: BraceletReading
  hoursWithoutUpdate?: number
  missedTasksCount?: number
}): { newRiskTier: RiskTier; alerts: Array<{ severity: AlertSeverity; reason: string }> } {
  const result = evaluateBraceletReading(context)
  // Return legacy format - just use current tier as we can't recalculate without events
  return {
    newRiskTier: monitoringTierToRiskTier(context.patient.monitoring_tier || 1),
    alerts: result.alerts,
  }
}
