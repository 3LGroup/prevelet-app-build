/**
 * Event Manager for Patient Monitoring Tier System
 *
 * Handles creation and management of patient events that affect
 * the monitoring tier calculation.
 */

import { supabase } from './supabase'
import { EVENT_CONFIG, calculateMonitoringTier, getCheckInDays } from './risk-engine'
import { theme } from './theme'
import { t } from './i18n'
import type {
  Patient,
  PatientEvent,
  PatientEventType,
  Medication,
  CheckIn,
  CheckInResponse,
  MonitoringTier,
} from '../types/database'

// ============================================
// EVENT CREATION
// ============================================

/**
 * Create a patient event with auto-calculated expiration
 */
export async function createPatientEvent(
  patientId: string,
  eventType: PatientEventType,
  options?: {
    notes?: string
    createdBy?: string
    /** When it happened (default now). A booster runs from THIS date, so an
     *  event logged after the fact only counts for what's left of its window. */
    occurredAt?: Date
  }
): Promise<PatientEvent | null> {
  const config = EVENT_CONFIG[eventType]
  if (!config) {
    console.error(`Unknown event type: ${eventType}`)
    return null
  }

  const expiresAt = new Date(options?.occurredAt ?? new Date())
  expiresAt.setDate(expiresAt.getDate() + config.durationDays)
  if (expiresAt.getTime() <= Date.now()) return null // already outside its window

  const { data, error } = await supabase
    .from('patient_events')
    .insert({
      patient_id: patientId,
      event_type: eventType,
      points: config.points,
      expires_at: expiresAt.toISOString(),
      notes: options?.notes || null,
      created_by: options?.createdBy || null,
    })
    .select()
    .single()

  if (error) {
    console.error('Failed to create patient event:', error)
    return null
  }

  // Trigger tier recalculation
  await recalculatePatientTier(patientId)

  return data as PatientEvent
}

// ============================================
// EVENT QUERIES
// ============================================

/**
 * Get all active (non-expired) events for a patient
 */
export async function getActiveEvents(patientId: string): Promise<PatientEvent[]> {
  const { data, error } = await supabase
    .from('patient_events')
    .select('*')
    .eq('patient_id', patientId)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Failed to fetch active events:', error)
    return []
  }

  return data as PatientEvent[]
}

/**
 * Get all events for a patient (including expired)
 */
export async function getAllEvents(
  patientId: string,
  limit: number = 50
): Promise<PatientEvent[]> {
  const { data, error } = await supabase
    .from('patient_events')
    .select('*')
    .eq('patient_id', patientId)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) {
    console.error('Failed to fetch events:', error)
    return []
  }

  return data as PatientEvent[]
}

/**
 * Check if a specific event type is currently active
 */
export async function hasActiveEvent(
  patientId: string,
  eventType: PatientEventType
): Promise<boolean> {
  const { count, error } = await supabase
    .from('patient_events')
    .select('*', { count: 'exact', head: true })
    .eq('patient_id', patientId)
    .eq('event_type', eventType)
    .gt('expires_at', new Date().toISOString())

  if (error) {
    console.error('Failed to check active event:', error)
    return false
  }

  return (count || 0) > 0
}

// ============================================
// TIER RECALCULATION
// ============================================

/**
 * Recalculate and update the patient's monitoring tier
 */
export async function recalculatePatientTier(patientId: string): Promise<{
  tier: MonitoringTier
  totalScore: number
  nextCheckIn: string
} | null> {
  try {
    // Fetch all required data
    const [patientResult, eventsResult, medicationsResult, checkInsResult] = await Promise.all([
      supabase.from('patients').select('*').eq('id', patientId).single(),
      getActiveEvents(patientId),
      supabase.from('medications').select('*').eq('patient_id', patientId).eq('status', 'active'),
      supabase
        .from('check_ins')
        .select('*')
        .eq('patient_id', patientId)
        .gte('scheduled_at', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString())
        .order('scheduled_at', { ascending: false }),
    ])

    if (patientResult.error || !patientResult.data) {
      console.error('Failed to fetch patient:', patientResult.error)
      return null
    }

    const patient = patientResult.data as Patient
    const events = eventsResult
    const medications = (medicationsResult.data || []) as Medication[]
    const checkIns = (checkInsResult.data || []) as CheckIn[]

    // Fetch responses for recent check-ins
    let responses: CheckInResponse[] = []
    if (checkIns.length > 0) {
      const checkInIds = checkIns.map((c) => c.id)
      const { data: responseData } = await supabase
        .from('check_in_responses')
        .select('*')
        .in('check_in_id', checkInIds)

      responses = (responseData || []) as CheckInResponse[]
    }

    // Calculate the tier
    const result = calculateMonitoringTier({
      patient,
      events,
      medications,
      checkIns,
      checkInResponses: responses,
    })

    // Calculate next check-in date
    const checkInDays = getCheckInDays(result.tier)
    const nextCheckIn = new Date()
    nextCheckIn.setDate(nextCheckIn.getDate() + checkInDays)
    nextCheckIn.setHours(9, 0, 0, 0) // Default to 9 AM

    // Update the patient record
    const { error: updateError } = await supabase
      .from('patients')
      .update({
        monitoring_tier: result.tier,
        baseline_score: result.baselineScore,
        total_score: result.totalScore,
        next_check_in: nextCheckIn.toISOString(),
      })
      .eq('id', patientId)

    if (updateError) {
      console.error('Failed to update patient tier:', updateError)
      return null
    }

    return {
      tier: result.tier,
      totalScore: result.totalScore,
      nextCheckIn: nextCheckIn.toISOString(),
    }
  } catch (error) {
    console.error('Error recalculating patient tier:', error)
    return null
  }
}

// ============================================
// CAREGIVER OVERRIDE
// ============================================

/**
 * Set caregiver safety override (forces Tier 3)
 */
export async function setCaregiverOverride(
  patientId: string,
  caregiverId: string,
  durationDays: number = 7
): Promise<boolean> {
  const overrideUntil = new Date()
  overrideUntil.setDate(overrideUntil.getDate() + durationDays)

  // Calculate next check-in (daily for Tier 3)
  const nextCheckIn = new Date()
  nextCheckIn.setDate(nextCheckIn.getDate() + 1)
  nextCheckIn.setHours(9, 0, 0, 0)

  const { error } = await supabase
    .from('patients')
    .update({
      caregiver_override: true,
      caregiver_override_until: overrideUntil.toISOString(),
      caregiver_override_by: caregiverId,
      monitoring_tier: 3,
      next_check_in: nextCheckIn.toISOString(),
    })
    .eq('id', patientId)

  if (error) {
    console.error('Failed to set caregiver override:', error)
    return false
  }

  return true
}

/**
 * Clear caregiver override
 */
export async function clearCaregiverOverride(patientId: string): Promise<boolean> {
  const { error } = await supabase
    .from('patients')
    .update({
      caregiver_override: false,
      caregiver_override_until: null,
      caregiver_override_by: null,
    })
    .eq('id', patientId)

  if (error) {
    console.error('Failed to clear caregiver override:', error)
    return false
  }

  // Recalculate tier without override
  await recalculatePatientTier(patientId)

  return true
}

/**
 * Check if caregiver override is currently active
 */
export function isOverrideActive(patient: Patient): boolean {
  if (!patient.caregiver_override) return false
  if (!patient.caregiver_override_until) return false

  return new Date(patient.caregiver_override_until) > new Date()
}

// ============================================
// BULK OPERATIONS
// ============================================

/**
 * Create multiple events at once (used during onboarding)
 */
export async function createMultipleEvents(
  patientId: string,
  events: Array<{
    eventType: PatientEventType
    notes?: string
    createdBy?: string
  }>
): Promise<PatientEvent[]> {
  const createdEvents: PatientEvent[] = []

  for (const event of events) {
    const result = await createPatientEvent(patientId, event.eventType, {
      notes: event.notes,
      createdBy: event.createdBy,
    })
    if (result) {
      createdEvents.push(result)
    }
  }

  // Only recalculate once after all events
  if (createdEvents.length > 0) {
    await recalculatePatientTier(patientId)
  }

  return createdEvents
}

// ============================================
// EVENT HELPERS
// ============================================

/**
 * Get event display information
 */
export function getEventDisplayInfo(eventType: PatientEventType): {
  label: string
  icon: string
  color: string
} {
  const displayInfo: Record<PatientEventType, { label: string; icon: string; color: string }> = {
    hospital_admission: {
      label: t('common.eventHospitalAdmission'),
      icon: 'bed-outline',
      color: theme.status.red, // systemRed
    },
    ed_visit: {
      label: t('common.eventEdVisit'),
      icon: 'medkit-outline',
      color: theme.status.orange, // systemOrange
    },
    fall_no_injury: {
      label: t('common.eventFallNoInjury'),
      icon: 'warning-outline',
      color: theme.status.yellow, // systemYellow, increased contrast (legible as an icon on light)
    },
    fall_with_injury: {
      label: t('common.eventFallWithInjury'),
      icon: 'alert-circle-outline',
      color: theme.status.red, // systemRed
    },
    caregiver_concern: {
      label: t('common.eventCaregiverConcern'),
      icon: 'flag-outline',
      color: theme.brand.tint, // the tint — a caregiver's own flag
    },
    moderate_symptom: {
      label: t('common.eventModerateSymptom'),
      icon: 'fitness-outline',
      color: theme.brand.tintSoft, // periwinkle
    },
  }

  return displayInfo[eventType] || {
    label: eventType,
    icon: 'help-circle-outline',
    color: theme.status.gray, // systemGray
  }
}

/**
 * Check if an event is still active (not expired)
 */
export function isEventActive(event: PatientEvent): boolean {
  return new Date(event.expires_at) > new Date()
}

/**
 * Get days until event expires
 */
export function getDaysUntilExpiry(event: PatientEvent): number {
  const now = new Date()
  const expires = new Date(event.expires_at)
  const diffMs = expires.getTime() - now.getTime()
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)))
}
