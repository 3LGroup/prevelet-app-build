/**
 * A reminder — detail, edit, and the booked state ("I've booked it").
 * Pushed over the tabs with the native iOS bar.
 */
import React from 'react'
import { useLocalSearchParams } from 'expo-router'
import { ReminderDetail } from '../../components/reminders'

export default function ReminderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <ReminderDetail id={typeof id === 'string' ? id : undefined} />
}
