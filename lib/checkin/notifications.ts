/**
 * Check-in notifications — namespace `checkin:` only (never cancel anything
 * else).
 *
 * Since the V1 push copy (Oct 2026) the device schedules NONE of its own:
 * the monthly review notice (#11) is sent by the server to the patient and
 * every caregiver (care-scheduler → notification outbox), and a daily
 * check-in reminder is not an approved push. syncCheckinNotifications only
 * clears what an earlier version scheduled on this phone.
 */
import { Platform } from 'react-native'
import { notificationService } from '../../services/notifications'
import type { Patient } from '../../types/database'
import { CHECKIN_PREFIX, dailyReminderId } from './schedule'
import { localDateKey } from '../dates'

export interface CheckinNotificationState {
  dailyDoneToday: boolean
  /** The next monthly due date, or null when it isn't a fixed date (MonthlyStatus.notifiable). */
  monthlyDueOn: string | null
}

let queue: Promise<void> = Promise.resolve()

/** Clear check-in notifications an earlier version scheduled on this phone. */
export function syncCheckinNotifications(
  patient: Pick<Patient, 'id' | 'chronic_illnesses' | 'cognitive_status'> | null,
  state: CheckinNotificationState,
  now: Date = new Date(),
): Promise<void> {
  // Serialised: two syncs must not interleave their cancel / schedule steps.
  queue = queue.then(() => sync(patient, state, now)).catch((e) => {
    console.warn('[checkin] notification sync failed:', e)
  })
  return queue
}

async function sync(
  _patient: Pick<Patient, 'id' | 'chronic_illnesses' | 'cognitive_status'> | null,
  _state: CheckinNotificationState,
  _now: Date,
): Promise<void> {
  if (Platform.OS === 'web') return
  await notificationService.cancelByPrefix(CHECKIN_PREFIX)
}

/** After today's check-in: drop today's reminder at once (the landing re-syncs the rest). */
export async function cancelTodaysDailyReminder(now: Date = new Date()): Promise<void> {
  if (Platform.OS === 'web') return
  await notificationService.cancelNotification(dailyReminderId(localDateKey(now)))
}

/** After a monthly review: drop every scheduled monthly notification. */
export async function cancelMonthlyReminders(): Promise<void> {
  if (Platform.OS === 'web') return
  await notificationService.cancelByPrefix(`${CHECKIN_PREFIX}monthly:`)
}
