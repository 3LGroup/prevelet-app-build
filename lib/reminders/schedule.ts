/**
 * Reminders — local notifications.
 *
 * `syncReminderNotifications(reminders)` is the ONE way reminder pushes are
 * scheduled: it cancels everything in the `reminder:` namespace (never other
 * features' notifications) and schedules the next push(es) of every active,
 * enabled reminder, ids `reminder:<id>:<slot>`. Call it after every create,
 * edit, completion, snooze and delete, on the Reminders landing load, and at
 * app start (see lib/reminders/api.ts → refreshReminderNotifications).
 *
 * What fires when is decided by the pure rules (rules.ts → notificationPlan);
 * this module only turns a plan into text and schedules it.
 *
 * Lab and personal reminders ring on the person's OWN phone. APPOINTMENTS are
 * not scheduled here: since the V1 push copy (Oct 2026) the server sends their
 * notices (#7 24 h / 2 h before, #8 booking 7 / 2 days before the target date,
 * #9 attendance) to the patient and every caregiver (care-scheduler →
 * notification outbox). Browsers can't schedule (the service would show the
 * notification immediately), so web schedules nothing.
 */
import { Platform } from 'react-native'
import type { Reminder } from '../../types/database'
import { notificationService } from '../../services/notifications'
import { useSettingsStore } from '../../stores/settingsStore'
import { currentActor } from '../actor'
import { t, fmtTime } from '../i18n'
import { notificationPlan, appointmentAt, type PlannedNotice } from './rules'
import { displayTitle } from './format'
import { loadSnoozes, activeSnooze } from './storage'

export const REMINDER_PREFIX = 'reminder:'

/** Leave room in iOS's 64 pending local notifications for doses and check-ins. */
const MAX_SCHEDULED = 32

export const reminderNotificationId = (reminderId: string, slot: string) => `${REMINDER_PREFIX}${reminderId}:${slot}`

/** Title + body for one planned push. */
export function noticeText(r: Reminder, p: PlannedNotice): { title: string; body: string } {
  const name = displayTitle(r)
  const appt = appointmentAt(r)
  const time = appt ? fmtTime(appt) : ''
  switch (p.message) {
    case 'appt_tomorrow':
      return r.kind === 'lab'
        ? { title: t('rem.notif.labTitle'), body: t('rem.notif.labApptTomorrow', { test: name, time }) }
        : { title: t('rem.notif.apptTitle'), body: t('rem.notif.apptTomorrow', { appointment: name, time }) }
    case 'appt_today':
      return r.kind === 'lab'
        ? { title: t('rem.notif.labTitle'), body: t('rem.notif.labApptToday', { test: name, time }) }
        : { title: t('rem.notif.apptTitle'), body: t('rem.notif.apptToday', { appointment: name, time }) }
    case 'book':
      return { title: name, body: t('rem.notif.book') }
    case 'lab_soon':
      return { title: name, body: t('rem.notif.labSoon') }
    case 'lab_today':
      return { title: t('rem.notif.labTitle'), body: t('rem.notif.labToday', { test: name }) }
    case 'lab_overdue':
      return { title: t('rem.notif.labTitle'), body: t('rem.notif.labOverdue', { test: name }) }
    case 'personal':
    default:
      return { title: t('rem.notif.personalTitle'), body: name }
  }
}

let queue: Promise<void> = Promise.resolve()

/**
 * Replace every scheduled reminder push with the ones `reminders` call for.
 * Pass the patient's FULL list (done rows are ignored). Calls are queued, so
 * two quick syncs never interleave their cancel and schedule steps.
 */
export function syncReminderNotifications(reminders: Reminder[]): Promise<void> {
  queue = queue
    .then(() => run(reminders))
    .catch((e) => console.warn('[reminders] notification sync failed:', e))
  return queue
}

async function run(reminders: Reminder[]): Promise<void> {
  await notificationService.cancelByPrefix(REMINDER_PREFIX)
  if (Platform.OS === 'web') return
  if (!useSettingsStore.getState().notifPush) return
  if (currentActor().role !== 'patient') return

  const now = new Date()
  const snoozes = await loadSnoozes()
  const items = reminders
    .filter((r) => r.kind !== 'appointment')
    .flatMap((r) => notificationPlan(r, now, activeSnooze(snoozes, r, now)).map((p) => ({ r, p })))
    .sort((a, b) => a.p.at.getTime() - b.p.at.getTime())
    .slice(0, MAX_SCHEDULED)

  for (const { r, p } of items) {
    const { title, body } = noticeText(r, p)
    await notificationService.notify({
      identifier: reminderNotificationId(r.id, p.slot),
      title,
      body,
      at: p.at,
      data: { type: 'reminder', reminderId: r.id, url: `/reminder/${r.id}` },
    })
  }
}
