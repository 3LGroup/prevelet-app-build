// Adaptive check-in questions based on patient monitoring tier and conditions
//
// `question` is the English source text; it is also stored with each answer
// (check_in_responses.question_text) and in alert reasons, so it stays English.
// The check-in screen shows a translation looked up by id — 'home.q_<id>' in
// lib/strings/patientHome.ts — so a new question id needs a key there too.

import type { MonitoringTier, RiskTier } from '../types/database'
import { hasMemoryDifficulty } from './cognition'

export interface CheckinQuestion {
  id: string
  question: string
  severity: 'high' | 'medium' | 'low'
  condition?: string // Optional: specific chronic illness this relates to
  /** The answer that means something is wrong. Most questions ask about a
   *  problem ("Did you fall?"), so yes; "Are you feeling okay?" is the
   *  reverse — there, no is the worrying answer. Defaults to true. */
  concernIf?: boolean
}

/** Whether an answer to this question means something may be wrong. */
export function isConcerning(q: CheckinQuestion, answer: boolean | undefined): boolean {
  return answer !== undefined && answer === (q.concernIf ?? true)
}

// Base questions everyone gets
const BASE_QUESTIONS: CheckinQuestion[] = [
  { id: 'okay', question: 'Are you feeling okay overall?', severity: 'low', concernIf: false },
  { id: 'fall', question: 'Did you fall today?', severity: 'high' },
]

// High-risk questions (added for high-risk patients)
const HIGH_RISK_QUESTIONS: CheckinQuestion[] = [
  { id: 'chest_pain', question: 'Do you have chest pain?', severity: 'high' },
  { id: 'breathing', question: 'Are you having trouble breathing?', severity: 'high' },
  { id: 'dizzy', question: 'Are you feeling dizzy?', severity: 'medium' },
  { id: 'weakness', question: 'Do you feel weak or unsteady?', severity: 'medium' },
]

// Medium-risk questions
const MEDIUM_RISK_QUESTIONS: CheckinQuestion[] = [
  { id: 'dizzy', question: 'Are you feeling dizzy?', severity: 'medium' },
  { id: 'pain', question: 'Are you in any pain today?', severity: 'medium' },
]

// Condition-specific questions
const CONDITION_QUESTIONS: Record<string, CheckinQuestion[]> = {
  diabetes: [
    { id: 'sugar_high', question: 'Do you feel like your sugar is too high?', severity: 'medium', condition: 'diabetes' },
    { id: 'sugar_low', question: 'Do you feel shaky or sweaty (low sugar)?', severity: 'high', condition: 'diabetes' },
  ],
  heart_disease: [
    { id: 'chest_pain', question: 'Do you have chest pain or tightness?', severity: 'high', condition: 'heart_disease' },
    { id: 'swelling', question: 'Are your legs or ankles swollen?', severity: 'medium', condition: 'heart_disease' },
  ],
  hypertension: [
    { id: 'headache', question: 'Do you have a severe headache?', severity: 'medium', condition: 'hypertension' },
    { id: 'dizzy', question: 'Are you feeling dizzy or lightheaded?', severity: 'medium', condition: 'hypertension' },
  ],
  copd: [
    { id: 'breathing', question: 'Are you having trouble breathing?', severity: 'high', condition: 'copd' },
    { id: 'coughing', question: 'Are you coughing more than usual?', severity: 'medium', condition: 'copd' },
  ],
  stroke_history: [
    { id: 'face_drooping', question: 'Is your face drooping or numb?', severity: 'high', condition: 'stroke_history' },
    { id: 'arm_weakness', question: 'Is one arm weak or numb?', severity: 'high', condition: 'stroke_history' },
    { id: 'speech', question: 'Is your speech slurred or strange?', severity: 'high', condition: 'stroke_history' },
  ],
  dementia: [
    { id: 'confused', question: 'Are you feeling more confused than usual?', severity: 'medium', condition: 'dementia' },
  ],
  parkinsons: [
    { id: 'tremor', question: 'Are your tremors worse than usual?', severity: 'medium', condition: 'parkinsons' },
    { id: 'balance', question: 'Are you having trouble with balance?', severity: 'medium', condition: 'parkinsons' },
  ],
  osteoporosis: [
    { id: 'bone_pain', question: 'Are you experiencing bone or back pain?', severity: 'medium', condition: 'osteoporosis' },
  ],
  kidney_disease: [
    { id: 'urination', question: 'Are you urinating less than normal?', severity: 'medium', condition: 'kidney_disease' },
    { id: 'swelling', question: 'Do you have unusual swelling?', severity: 'medium', condition: 'kidney_disease' },
  ],
}

// Legacy interface for backward compatibility
export interface PatientContextLegacy {
  riskTier: RiskTier
  chronicIllnesses: string[]
  cognitiveStatus?: string
}

// New interface using monitoring tier
export interface PatientContext {
  monitoringTier: MonitoringTier
  chronicIllnesses: string[]
  cognitiveStatus?: string
}

/**
 * Convert monitoring tier to equivalent risk tier for question selection
 * Tier 3 (Daily) → high
 * Tier 2 (48hr) → medium
 * Tier 1 (Weekly) → low
 */
function tierToRiskLevel(tier: MonitoringTier): RiskTier {
  switch (tier) {
    case 3: return 'high'
    case 2: return 'medium'
    case 1: return 'low'
    default: return 'low'
  }
}

/**
 * Whether a patient should be skipped from the check-in question flow entirely.
 * Alzheimer's / dementia / cognitive-impairment patients can't give reliable
 * answers, so we don't ask — we rely on vitals + caregiver input instead.
 * (Product/clinical review, item 5.)
 */
export function shouldSkipCheckin(context: {
  chronicIllnesses: string[]
  cognitiveStatus?: string | null
}): boolean {
  // Only significant difficulty or dementia skips the check-in (founder, 25 Nov 2026: a new
  // account that answered "Some difficulty" had no Check-in tab, unlike the demo).
  return (
    context.cognitiveStatus === 'severe' ||
    // Stored condition names vary in case ("Dementia" from the options table).
    (context.chronicIllnesses ?? []).some((c) => /dementia|alzheimer/i.test(c))
  )
}

/**
 * Get adaptive questions based on monitoring tier and conditions
 */
export function getAdaptiveQuestions(context: PatientContext): CheckinQuestion[] {
  // Skip the flow entirely for cognitively-impaired / dementia patients.
  if (shouldSkipCheckin(context)) {
    return []
  }

  const questions: CheckinQuestion[] = [...BASE_QUESTIONS]
  const addedIds = new Set(questions.map(q => q.id))

  // Convert tier to risk level for question selection
  const riskLevel = tierToRiskLevel(context.monitoringTier)

  // Add tier-specific questions
  // Tier 3 (Daily) gets the most thorough questioning
  if (riskLevel === 'high') {
    HIGH_RISK_QUESTIONS.forEach(q => {
      if (!addedIds.has(q.id)) {
        questions.push(q)
        addedIds.add(q.id)
      }
    })
  } else if (riskLevel === 'medium') {
    MEDIUM_RISK_QUESTIONS.forEach(q => {
      if (!addedIds.has(q.id)) {
        questions.push(q)
        addedIds.add(q.id)
      }
    })
  }

  // Add condition-specific questions
  context.chronicIllnesses.forEach(illness => {
    const conditionQs = CONDITION_QUESTIONS[illness]
    if (conditionQs) {
      conditionQs.forEach(q => {
        if (!addedIds.has(q.id)) {
          questions.push(q)
          addedIds.add(q.id)
        }
      })
    }
  })

  // Sort by severity (high first) but put general wellness "okay" question first
  // This provides a better UX - start with general wellness before specific symptoms
  return questions.sort((a, b) => {
    // "okay" question should be first (general wellness check)
    if (a.id === 'okay') return -1
    if (b.id === 'okay') return 1
    const severityOrder = { high: 0, medium: 1, low: 2 }
    return severityOrder[a.severity] - severityOrder[b.severity]
  })
}

/**
 * Legacy function for backward compatibility
 * @deprecated Use getAdaptiveQuestions with monitoringTier instead
 */
export function getAdaptiveQuestionsLegacy(context: PatientContextLegacy): CheckinQuestion[] {
  const riskToTier: Record<RiskTier, MonitoringTier> = {
    high: 3,
    medium: 2,
    low: 1,
  }
  return getAdaptiveQuestions({
    monitoringTier: riskToTier[context.riskTier],
    chronicIllnesses: context.chronicIllnesses,
    cognitiveStatus: context.cognitiveStatus,
  })
}

// Note: getCheckInDays is defined in risk-engine.ts to avoid duplication
// Import from there: import { getCheckInDays } from './risk-engine'
