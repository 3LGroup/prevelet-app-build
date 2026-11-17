import { useEffect, useRef, useCallback } from 'react'
import { hasOpenSimilarAlert } from '../lib/alert-dedupe'
import { supabase } from '../lib/supabase'
import { broadcastAlert } from '../lib/realtime-alerts'
import { generateBraceletReading } from '../lib/bracelet-simulator'
import { evaluateRisk } from '../lib/risk-engine'
import { createPatientEvent, recalculatePatientTier, getActiveEvents } from '../lib/event-manager'
import { SAFETY } from '../constants/safety'
import type { Patient, BraceletReading, PatientEventType } from '../types/database'

/**
 * A simulated fall takes the same two-stage path as a real one (File 05 §3):
 * a PENDING alert, "Are you okay?" for the wearer, caregivers only at 0:30.
 * Any other simulated finding is stored as an ordinary alert.
 */
async function insertSimulatedAlert(patient: Patient, alert: { severity: string; reason: string }) {
  if (/fall detected/i.test(alert.reason) && !/risk/i.test(alert.reason)) {
    if ((patient as any).fall_detection_enabled === false) return
    await supabase.from('alerts').insert({
      patient_id: patient.id,
      severity: alert.severity,
      reason: alert.reason,
      acknowledged: false,
      state: 'pending',
      category: 'critical',
      source: 'fall_sensor',
      escalate_at: new Date(Date.now() + SAFETY.FALL_WEARER_WINDOW_SEC * 1000).toISOString(),
    })
    return // no caregiver broadcast yet — the wearer answers first
  }
  await supabase.from('alerts').insert({
    patient_id: patient.id,
    severity: alert.severity,
    reason: alert.reason,
    acknowledged: false,
  })
  await broadcastAlert({ patient_id: patient.id, severity: alert.severity, reason: alert.reason })
}

/**
 * Check if a reading has abnormal vitals that should trigger an event
 */
function hasAbnormalVitals(reading: Partial<BraceletReading>): boolean {
  const hr = reading.heart_rate
  const temp = reading.body_temperature

  // Critical heart rate (< 50 or > 120)
  if (hr && (hr < 50 || hr > 120)) return true

  // High temperature (>= 38.5°C)
  if (temp && temp >= 38.5) return true

  return false
}

interface UseBraceletSimulatorOptions {
  patient: Patient | null
  enabled?: boolean
  intervalMs?: number
  onReadingGenerated?: () => void
}

/**
 * Hook to simulate bracelet readings for development/testing
 * Generates realistic vitals data and updates the database
 */
export function useBraceletSimulator({
  patient,
  enabled = false,
  intervalMs = 30000, // 30 seconds default
  onReadingGenerated,
}: UseBraceletSimulatorOptions) {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  // Use refs to avoid stale closure issues and prevent unnecessary re-renders
  const onReadingGeneratedRef = useRef(onReadingGenerated)
  const patientRef = useRef(patient)
  const hasStartedRef = useRef(false)

  // Keep refs updated with latest values
  useEffect(() => {
    onReadingGeneratedRef.current = onReadingGenerated
  }, [onReadingGenerated])

  useEffect(() => {
    patientRef.current = patient
  }, [patient])

  const generateReading = useCallback(async () => {
    const currentPatient = patientRef.current
    if (!currentPatient) return

    try {
      // Generate a realistic reading
      const reading = generateBraceletReading({
        patientId: currentPatient.id,
        activityPattern: 'normal',
        simulateFall: false,
        simulateAbnormalVitals: false,
      })

      // Insert into database
      const { data: insertedReading, error: insertError } = await supabase
        .from('bracelet_readings')
        .insert({
          patient_id: reading.patient_id,
          heart_rate: reading.heart_rate,
          activity: reading.activity,
          fall_detected: reading.fall_detected,
          body_temperature: reading.body_temperature,
          location: reading.location,
          systolic: reading.systolic,
          diastolic: reading.diastolic,
          spo2: reading.spo2,
          sleep_minutes: reading.sleep_minutes,
          timestamp: reading.timestamp,
        })
        .select()
        .single()

      if (insertError) {
        console.error('Failed to insert bracelet reading:', insertError)
        return
      }

      // Fetch current patient data to avoid stale comparisons
      const { data: latestPatient } = await supabase
        .from('patients')
        .select('risk_tier')
        .eq('id', currentPatient.id)
        .single()

      const currentRiskTier = latestPatient?.risk_tier || currentPatient.risk_tier

      // Evaluate risk
      const riskResult = evaluateRisk({
        patient: { ...currentPatient, risk_tier: currentRiskTier },
        reading: insertedReading,
      })

      // Update patient risk tier if changed
      if (riskResult.newRiskTier !== currentRiskTier) {
        await supabase
          .from('patients')
          .update({ risk_tier: riskResult.newRiskTier })
          .eq('id', currentPatient.id)
      }

      // Create alerts if any
      for (const alert of riskResult.alerts) {
        // Simulated readings repeat the same finding every interval — don't stack them.
        if (await hasOpenSimilarAlert(currentPatient.id, alert.reason)) continue
        await insertSimulatedAlert(currentPatient, alert)
      }

      // Create patient events for fall detection (affects monitoring tier)
      if (reading.fall_detected) {
        // If patient is on blood thinners, treat falls as potentially more serious
        const fallEventType = currentPatient.blood_thinner ? 'fall_with_injury' : 'fall_no_injury'
        await createPatientEvent(currentPatient.id, fallEventType, {
          notes: 'Detected by bracelet sensor',
        })
        // Recalculate tier after fall event
        await recalculatePatientTier(currentPatient.id)
      }

      // Create moderate_symptom event for abnormal vitals
      if (hasAbnormalVitals(reading)) {
        await createPatientEvent(currentPatient.id, 'moderate_symptom', {
          notes: `Abnormal vitals: HR ${reading.heart_rate} bpm, Temp ${reading.body_temperature}°C`,
        })
        // Recalculate tier after symptom event
        await recalculatePatientTier(currentPatient.id)
      }

      console.log('[BraceletSimulator] Generated reading:', {
        heartRate: reading.heart_rate,
        activity: reading.activity,
        temperature: reading.body_temperature,
        riskTier: riskResult.newRiskTier,
        alertsGenerated: riskResult.alerts.length,
        fallDetected: reading.fall_detected,
        abnormalVitals: hasAbnormalVitals(reading),
      })

      onReadingGeneratedRef.current?.()
    } catch (error) {
      console.error('[BraceletSimulator] Error:', error)
    }
  }, []) // No dependencies - uses refs

  // Start/stop interval based on enabled state
  // Only depends on enabled and patient.id to prevent constant restarts
  const patientId = patient?.id
  useEffect(() => {
    // Don't start if already running or no patient
    if (!enabled || !patientId) {
      // Clean up if disabled
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
        hasStartedRef.current = false
      }
      return
    }

    // Prevent multiple starts
    if (hasStartedRef.current) return
    hasStartedRef.current = true

    // Generate immediately on enable
    generateReading()

    // Then generate at interval
    intervalRef.current = setInterval(generateReading, intervalMs)
    console.log(`[BraceletSimulator] Started with ${intervalMs}ms interval`)

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
        hasStartedRef.current = false
        console.log('[BraceletSimulator] Stopped')
      }
    }
  }, [enabled, patientId, intervalMs, generateReading])

  // Manual trigger function with full risk evaluation
  const triggerReading = useCallback(async (options?: {
    simulateFall?: boolean
    simulateAbnormalVitals?: boolean
  }) => {
    const currentPatient = patientRef.current
    if (!currentPatient) return

    const reading = generateBraceletReading({
      patientId: currentPatient.id,
      ...options,
    })

    // Insert into database
    const { data: insertedReading, error } = await supabase
      .from('bracelet_readings')
      .insert({
        patient_id: reading.patient_id,
        heart_rate: reading.heart_rate,
        activity: reading.activity,
        fall_detected: reading.fall_detected,
        body_temperature: reading.body_temperature,
        location: reading.location,
        systolic: reading.systolic,
        diastolic: reading.diastolic,
        spo2: reading.spo2,
        sleep_minutes: reading.sleep_minutes,
        timestamp: reading.timestamp,
      })
      .select()
      .single()

    if (error) {
      console.error('Failed to insert manual reading:', error)
      return
    }

    // Fetch current patient data to avoid stale comparisons
    const { data: latestPatient } = await supabase
      .from('patients')
      .select('risk_tier')
      .eq('id', currentPatient.id)
      .single()

    const currentRiskTier = latestPatient?.risk_tier || currentPatient.risk_tier

    // Evaluate risk
    const riskResult = evaluateRisk({
      patient: { ...currentPatient, risk_tier: currentRiskTier },
      reading: insertedReading,
    })

    // Update patient risk tier if changed
    if (riskResult.newRiskTier !== currentRiskTier) {
      await supabase
        .from('patients')
        .update({ risk_tier: riskResult.newRiskTier })
        .eq('id', currentPatient.id)
    }

    // Create alerts if any (e.g., fall detected)
    for (const alert of riskResult.alerts) {
      if (await hasOpenSimilarAlert(currentPatient.id, alert.reason)) continue
      await insertSimulatedAlert(currentPatient, alert)
    }

    // Create patient events for fall detection (affects monitoring tier)
    if (reading.fall_detected) {
      // If patient is on blood thinners, treat falls as potentially more serious
      const fallEventType = currentPatient.blood_thinner ? 'fall_with_injury' : 'fall_no_injury'
      await createPatientEvent(currentPatient.id, fallEventType, {
        notes: 'Detected by bracelet sensor (manual trigger)',
      })
      // Recalculate tier after fall event
      await recalculatePatientTier(currentPatient.id)
      console.log('[BraceletSimulator] Fall event created:', fallEventType)
    }

    // Create moderate_symptom event for abnormal vitals
    if (hasAbnormalVitals(reading)) {
      await createPatientEvent(currentPatient.id, 'moderate_symptom', {
        notes: `Abnormal vitals: HR ${reading.heart_rate} bpm, Temp ${reading.body_temperature}°C`,
      })
      // Recalculate tier after symptom event
      await recalculatePatientTier(currentPatient.id)
      console.log('[BraceletSimulator] Moderate symptom event created for abnormal vitals')
    }

    onReadingGeneratedRef.current?.()
  }, []) // No dependencies - uses refs

  /**
   * Helper to delete all patient events and wait for completion
   * Uses RPC function to bypass RLS issues
   */
  const deleteAllEvents = async (patientId: string): Promise<boolean> => {
    // First count existing events
    const { count: beforeCount } = await supabase
      .from('patient_events')
      .select('*', { count: 'exact', head: true })
      .eq('patient_id', patientId)

    console.log(`[BraceletSimulator] Events before delete: ${beforeCount ?? 0}`)

    // Try RPC function first (bypasses RLS)
    const { data: deletedCount, error: rpcError } = await supabase
      .rpc('delete_patient_events', { p_patient_id: patientId })

    if (rpcError) {
      console.log('[BraceletSimulator] RPC delete failed, trying direct delete:', rpcError.message)
      // Fall back to direct delete (may fail due to RLS)
      const { error: directError } = await supabase
        .from('patient_events')
        .delete()
        .eq('patient_id', patientId)

      if (directError) {
        console.error('[BraceletSimulator] Direct DELETE also failed:', directError)
        return false
      }
    } else {
      console.log(`[BraceletSimulator] RPC deleted ${deletedCount} events`)
    }

    // Verify deletion
    const { count: afterCount } = await supabase
      .from('patient_events')
      .select('*', { count: 'exact', head: true })
      .eq('patient_id', patientId)

    console.log(`[BraceletSimulator] Events after delete: ${afterCount ?? 0}`)
    return (afterCount ?? 0) === 0 || (afterCount ?? 0) < (beforeCount ?? 0)
  }

  /**
   * Simulate Tier 1 conditions (Weekly monitoring)
   * Deletes all events - score should be baseline only (from patient conditions)
   */
  const simulateTier1 = useCallback(async () => {
    const currentPatient = patientRef.current
    if (!currentPatient) return

    // DELETE all events
    const deleted = await deleteAllEvents(currentPatient.id)
    if (!deleted) {
      console.error('[BraceletSimulator] Failed to delete events for Tier 1')
    }

    // Generate a normal, stable reading
    const reading = generateBraceletReading({
      patientId: currentPatient.id,
      activityPattern: 'normal',
      simulateFall: false,
      simulateAbnormalVitals: false,
    })

    await supabase.from('bracelet_readings').insert({
      patient_id: reading.patient_id,
      heart_rate: reading.heart_rate,
      activity: reading.activity,
      fall_detected: false,
      body_temperature: reading.body_temperature,
      location: reading.location,
      timestamp: reading.timestamp,
    })

    // Recalculate tier (should result in Tier 1 if no chronic conditions)
    const result = await recalculatePatientTier(currentPatient.id)
    console.log('[BraceletSimulator] Simulated Tier 1 (Weekly)', result)
    onReadingGeneratedRef.current?.()
  }, []) // No dependencies - uses refs

  /**
   * Simulate Tier 2 conditions (48-hour monitoring)
   * Target score: 3-5 points
   * Uses moderate_symptom x2 (2 points booster + 2 baseline = 4 total)
   */
  const simulateTier2 = useCallback(async () => {
    const currentPatient = patientRef.current
    if (!currentPatient) return

    // DELETE all existing events first
    const deleted = await deleteAllEvents(currentPatient.id)
    if (!deleted) {
      console.error('[BraceletSimulator] Failed to delete events for Tier 2')
    }

    // Add moderate_symptom events (1 point each, only affects booster, not baseline unless 2+)
    // 2 symptoms = 2 booster + 2 baseline (repeated symptoms) = 4 total
    await createPatientEvent(currentPatient.id, 'moderate_symptom', {
      notes: 'Simulated symptom 1 for Tier 2',
    })
    await createPatientEvent(currentPatient.id, 'moderate_symptom', {
      notes: 'Simulated symptom 2 for Tier 2',
    })

    // Generate a slightly elevated reading
    const reading = generateBraceletReading({
      patientId: currentPatient.id,
      activityPattern: 'sedentary',
    })

    await supabase.from('bracelet_readings').insert({
      patient_id: reading.patient_id,
      heart_rate: Math.min(95, reading.heart_rate + 10),
      activity: reading.activity,
      fall_detected: false,
      body_temperature: 37.2,
      location: reading.location,
      timestamp: reading.timestamp,
    })

    // Recalculate tier (should result in Tier 2)
    const result = await recalculatePatientTier(currentPatient.id)
    console.log('[BraceletSimulator] Simulated Tier 2 (48 Hours)', result)
    onReadingGeneratedRef.current?.()
  }, []) // No dependencies - uses refs

  /**
   * Simulate Tier 3 conditions (Daily monitoring)
   * Target score: 6+ points
   * Uses hospital_admission (3 pts) + fall_with_injury (3 pts)
   */
  const simulateTier3 = useCallback(async () => {
    const currentPatient = patientRef.current
    if (!currentPatient) return

    // DELETE all existing events first
    const deleted = await deleteAllEvents(currentPatient.id)
    if (!deleted) {
      console.error('[BraceletSimulator] Failed to delete events for Tier 3')
    }

    // Add high-impact events
    // hospital_admission = 3 booster + 2 baseline (medicalComplexity)
    // fall_with_injury = 3 booster + 2 baseline (functionalStatus)
    // Total: 6 booster + 4 baseline = 10 points (solid Tier 3)
    await createPatientEvent(currentPatient.id, 'hospital_admission', {
      notes: 'Simulated for Tier 3 testing',
    })
    await createPatientEvent(currentPatient.id, 'fall_with_injury', {
      notes: 'Simulated for Tier 3 testing',
    })

    // Generate abnormal vitals reading
    const reading = generateBraceletReading({
      patientId: currentPatient.id,
      simulateAbnormalVitals: true,
    })

    await supabase.from('bracelet_readings').insert({
      patient_id: reading.patient_id,
      heart_rate: reading.heart_rate,
      activity: 'resting',
      fall_detected: false,
      body_temperature: reading.body_temperature,
      location: reading.location,
      timestamp: reading.timestamp,
    })

    // Recalculate tier (should result in Tier 3)
    const result = await recalculatePatientTier(currentPatient.id)
    console.log('[BraceletSimulator] Simulated Tier 3 (Daily)', result)
    onReadingGeneratedRef.current?.()
  }, []) // No dependencies - uses refs

  /**
   * Helper to delete a single patient event
   * Uses RPC function to bypass RLS issues
   */
  const deleteSingleEvent = async (eventId: string, patientId: string): Promise<boolean> => {
    // Try RPC function to delete all then recreate others (workaround for single delete)
    // Or try direct delete first
    const { error } = await supabase
      .from('patient_events')
      .delete()
      .eq('id', eventId)

    if (error) {
      console.log('[BraceletSimulator] Direct delete failed:', error.message)
      // As a workaround, use the deleteAllEvents and recreate the other events
      // For now, just report the failure
      return false
    }
    return true
  }

  /**
   * Simulate score improvement
   * DELETES one active event to lower the score
   * (Must DELETE, not expire, because hasEventInDays checks created_at not expires_at)
   */
  const simulateImprovement = useCallback(async () => {
    const currentPatient = patientRef.current
    if (!currentPatient) return

    // Get active events
    const activeEvents = await getActiveEvents(currentPatient.id)

    if (activeEvents.length > 0) {
      // DELETE the most recent event (not expire - hasEventInDays checks created_at)
      const eventToDelete = activeEvents[0]
      const deleted = await deleteSingleEvent(eventToDelete.id, currentPatient.id)

      if (!deleted) {
        // RLS blocking single delete - try delete all and recreate rest
        console.log('[BraceletSimulator] Attempting bulk delete workaround...')
        const eventsToKeep = activeEvents.slice(1) // All except first
        await deleteAllEvents(currentPatient.id)

        // Recreate the events we want to keep
        for (const evt of eventsToKeep) {
          await createPatientEvent(currentPatient.id, evt.event_type, {
            notes: evt.notes || undefined,
          })
        }
        console.log('[BraceletSimulator] Deleted event via workaround:', eventToDelete.event_type)
      } else {
        console.log('[BraceletSimulator] Deleted event:', eventToDelete.event_type)
      }
    } else {
      console.log('[BraceletSimulator] No active events to delete')
    }

    // Generate a normal reading
    const reading = generateBraceletReading({
      patientId: currentPatient.id,
      activityPattern: 'normal',
    })

    await supabase.from('bracelet_readings').insert({
      patient_id: reading.patient_id,
      heart_rate: 72, // Nice stable heart rate
      activity: 'walking',
      fall_detected: false,
      body_temperature: 36.6, // Normal temp
      location: reading.location,
      timestamp: reading.timestamp,
    })

    // Recalculate tier
    await recalculatePatientTier(currentPatient.id)
    console.log('[BraceletSimulator] Simulated improvement')
    onReadingGeneratedRef.current?.()
  }, []) // No dependencies - uses refs

  /**
   * Simulate score degradation
   * Adds a moderate event to increase the score
   */
  const simulateDegradation = useCallback(async () => {
    const currentPatient = patientRef.current
    if (!currentPatient) return

    // Add a moderate_symptom event (1 point, stacks)
    await createPatientEvent(currentPatient.id, 'moderate_symptom', {
      notes: 'Simulated symptom for degradation testing',
    })

    // Generate a slightly concerning reading
    const reading = generateBraceletReading({
      patientId: currentPatient.id,
      activityPattern: 'sedentary',
    })

    await supabase.from('bracelet_readings').insert({
      patient_id: reading.patient_id,
      heart_rate: Math.min(110, reading.heart_rate + 20), // Elevated
      activity: 'resting',
      fall_detected: false,
      body_temperature: 37.5, // Slightly elevated
      location: reading.location,
      timestamp: reading.timestamp,
    })

    // Recalculate tier
    await recalculatePatientTier(currentPatient.id)
    console.log('[BraceletSimulator] Simulated degradation')
    onReadingGeneratedRef.current?.()
  }, []) // No dependencies - uses refs

  return {
    generateReading,
    triggerReading,
    simulateTier1,
    simulateTier2,
    simulateTier3,
    simulateImprovement,
    simulateDegradation,
  }
}

export default useBraceletSimulator
