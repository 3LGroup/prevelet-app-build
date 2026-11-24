/**
 * A person's Reminders for a caregiver (founder, 24 Nov 2026): the Individual's own
 * Reminders view (components/reminders/RemindersHome) with ?patientId=, opened
 * from the person's screen. Adding, changing and deleting: the Care Admin and the
 * caregivers they allow; everyone sees the list and can mark a reminder done.
 * Its own route because /reminders is the Individual's tab.
 */
import React, { useEffect, useMemo, useState } from 'react'
import { RemindersHome } from '../components/reminders'
import { useTargetPatient } from '../hooks/useTargetPatient'
import { useCanEditCare } from '../hooks/useCanEditCare'
import { clinicalFlagConditions, mergeConditions } from '../lib/conditions'

export default function CareRemindersScreen() {
  const { patient, viewer } = useTargetPatient()
  const canEdit = useCanEditCare(patient?.id ?? null, viewer) === true
  const [flags, setFlags] = useState<string[]>([])
  useEffect(() => {
    if (patient?.id) clinicalFlagConditions(patient.id).then(setFlags).catch(() => {})
  }, [patient?.id])
  const conditions = useMemo(
    () => mergeConditions(patient?.chronic_illnesses, patient?.other_conditions, flags),
    [patient?.chronic_illnesses, patient?.other_conditions, flags],
  )
  return <RemindersHome back patientId={patient?.id ?? null} conditions={conditions} dialysis={!!patient?.dialysis} canEdit={canEdit} />
}
