/**
 * Reminders tab (File 04 §11, File 01 §06) — appointments, lab tests and
 * personal health reminders for the signed-in person. The view itself is
 * components/reminders/RemindersHome, which takes a patient id so the same
 * screen can serve a caregiver.
 */
import React, { useEffect, useMemo, useState } from 'react'
import { RemindersHome } from '../../components/reminders'
import { useAuthStore } from '../../stores/authStore'
import { clinicalFlagConditions, mergeConditions } from '../../lib/conditions'

export default function RemindersTab() {
  const patient = useAuthStore((s) => s.patient)
  // Conditions a caregiver set as clinical flags count too (lib/conditions).
  const [flags, setFlags] = useState<string[]>([])
  useEffect(() => {
    if (patient?.id) clinicalFlagConditions(patient.id).then(setFlags).catch(() => {})
  }, [patient?.id])
  const conditions = useMemo(
    () => mergeConditions(patient?.chronic_illnesses, patient?.other_conditions, flags),
    [patient?.chronic_illnesses, patient?.other_conditions, flags],
  )
  return <RemindersHome patientId={patient?.id ?? null} conditions={conditions} dialysis={!!patient?.dialysis} />
}
