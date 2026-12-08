/**
 * The Sleep screen's wake-up alarm and bedtime reminder (17 Nov 2026). One alarm
 * per phone, kept in the settings store:
 *
 *   iPhone, iOS 26+   a real alarm through AlarmKit (modules/prevelet-alarm): rings
 *                     on silent and in Focus, full screen with Stop.
 *   iPhone, older     a Time Sensitive notification with a sound (`sleep:alarm`);
 *                     the silent switch mutes it, and the screen says so.
 *   Android           the phone's Clock app opens with the time filled in.
 *   Web               nothing: the screen shows the suggestions only.
 *
 * Local notifications here are namespaced `sleep:` and cleared by prefix, never all.
 */
import { Linking, Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import { notificationService } from '../../services/notifications'
import { useSettingsStore, type SleepAlarm } from '../../stores/settingsStore'
import { alarmKitAvailable, requestAlarmAuthorization, scheduleAlarmKit, cancelAlarmKit, clockAlarmAvailable, openClockAlarm } from '../../modules/prevelet-alarm'
import { t } from '../i18n'

export const ALARM_ID = 'sleep:alarm'
export const BEDTIME_ID = 'sleep:bedtime'

export type AlarmSupport = 'alarmkit' | 'notification' | 'clock' | 'none'

/** What this phone can do. */
export function alarmSupport(): AlarmSupport {
  if (Platform.OS === 'web') return 'none'
  if (Platform.OS === 'android') return 'clock'
  return alarmKitAvailable() ? 'alarmkit' : 'notification'
}

export type AlarmResult = 'set' | 'denied' | 'failed' | 'unsupported'

async function scheduleDaily(identifier: string, hour: number, minute: number, repeats: boolean, title: string, body: string, loud: boolean) {
  const trigger: Notifications.NotificationTriggerInput = repeats
    ? { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute }
    : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: nextDate(hour, minute) }
  await Notifications.scheduleNotificationAsync({
    identifier,
    content: { title, body, sound: true, ...(loud ? { interruptionLevel: 'timeSensitive' as const } : {}) },
    trigger,
  })
}

function nextDate(hour: number, minute: number): Date {
  const now = new Date()
  const d = new Date(now)
  d.setHours(hour, minute, 0, 0)
  if (d <= now) d.setDate(d.getDate() + 1)
  return d
}

/** Set the wake-up alarm (replacing any earlier one). */
export async function setWakeAlarm(hour: number, minute: number, repeats: boolean): Promise<AlarmResult> {
  const support = alarmSupport()
  if (support === 'none') return 'unsupported'
  // Android: the Clock app keeps the alarm; opening it again for the same time would add
  // a second one, so a Save that didn't change the time leaves it alone.
  const prev = useSettingsStore.getState().sleepAlarm
  if (support === 'clock' && prev?.kind === 'clock' && prev.hour === hour && prev.minute === minute) return 'set'
  await cancelWakeAlarm()
  const store = useSettingsStore.getState()
  try {
    if (support === 'alarmkit') {
      const auth = await requestAlarmAuthorization()
      if (auth !== 'authorized') return 'denied'
      const id = await scheduleAlarmKit(hour, minute, repeats, t('ind.sleepAlarmTitle'), t('ind.sleepAlarmStop'))
      store.setSleepAlarm({ hour, minute, repeats, kind: 'alarmkit', id })
      return 'set'
    }
    if (support === 'clock') {
      if (clockAlarmAvailable()) {
        // The native module sends the hour and minutes as Int, which the Clock app needs.
        await openClockAlarm(hour, minute, t('ind.sleepAlarmTitle'), repeats)
      } else {
        // A build without the module. RN would send the time as Double, which the Clock
        // app ignores, so it opens with the message only and the person picks the time.
        await Linking.sendIntent('android.intent.action.SET_ALARM', [
          { key: 'android.intent.extra.alarm.MESSAGE', value: t('ind.sleepAlarmTitle') },
        ])
      }
      // The Clock app owns it from here; we only remember what was asked.
      store.setSleepAlarm({ hour, minute, repeats, kind: 'clock' })
      return 'set'
    }
    const ok = await notificationService.requestPermissions()
    if (!ok) return 'denied'
    await scheduleDaily(ALARM_ID, hour, minute, repeats, t('ind.sleepAlarmTitle'), t('ind.sleepAlarmBody'), true)
    store.setSleepAlarm({ hour, minute, repeats, kind: 'notification' })
    return 'set'
  } catch (e) {
    console.warn('[sleep] alarm not set:', e)
    return 'failed'
  }
}

export async function cancelWakeAlarm(): Promise<void> {
  const store = useSettingsStore.getState()
  const a: SleepAlarm | null = store.sleepAlarm
  if (a?.kind === 'alarmkit' && a.id) cancelAlarmKit(a.id)
  if (Platform.OS !== 'web') await notificationService.cancelNotification(ALARM_ID)
  store.setSleepAlarm(null)
}

/** A quiet daily "time to get ready for bed" notification. */
export async function setBedtimeReminder(hour: number, minute: number): Promise<AlarmResult> {
  if (Platform.OS === 'web') return 'unsupported'
  const ok = await notificationService.requestPermissions()
  if (!ok) return 'denied'
  try {
    await notificationService.cancelNotification(BEDTIME_ID)
    await scheduleDaily(BEDTIME_ID, hour, minute, true, t('ind.sleepBedtimeTitle'), t('ind.sleepBedtimeBody'), false)
    useSettingsStore.getState().setBedtimeReminder({ hour, minute })
    return 'set'
  } catch (e) {
    console.warn('[sleep] bedtime reminder not set:', e)
    return 'failed'
  }
}

export async function cancelBedtimeReminder(): Promise<void> {
  if (Platform.OS !== 'web') await notificationService.cancelNotification(BEDTIME_ID)
  useSettingsStore.getState().setBedtimeReminder(null)
}
