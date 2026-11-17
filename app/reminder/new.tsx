/**
 * Add Reminder — pushed over the tabs with the native iOS bar. Optional
 * params: `kind` (appointment | lab | personal) to skip the type chooser,
 * `test` (a library test_code, from "Suggested for you"), and `patientId`
 * (a caregiver adding for the person they care for).
 */
import React from 'react'
import { useLocalSearchParams } from 'expo-router'
import { AddReminder } from '../../components/reminders'

export default function NewReminderScreen() {
  const params = useLocalSearchParams<{ kind?: string; test?: string; patientId?: string }>()
  return <AddReminder kind={params.kind} test={params.test} patientId={params.patientId} />
}
