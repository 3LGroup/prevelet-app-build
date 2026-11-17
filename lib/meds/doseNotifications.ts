/**
 * Dose notifications are sent by the SERVER since the V1 push copy (Oct 2026):
 * care-scheduler writes #1 "Time for your medication" at the dose time and #2
 * "Medication Not Confirmed" 30 minutes later to the patient AND every
 * caregiver, through the notification outbox — so a schedule a caregiver
 * changes rings on the patient's phone without the app being opened, and the
 * notice stays in the in-app history. There is no "Remind me later" push.
 *
 * This module only clears the local `dose:` notifications an earlier version
 * of the app scheduled on this phone (namespace `dose:` only — never
 * cancelAllNotifications).
 */
import { Platform } from 'react-native'
import { notificationService } from '../../services/notifications'

let cleared = false

/** Drop the dose notifications an earlier version scheduled here (once per launch). */
export function clearLegacyDoseNotifications(): Promise<void> {
  if (cleared || Platform.OS === 'web') return Promise.resolve()
  cleared = true
  return notificationService.cancelByPrefix('dose:').catch(() => {})
}
