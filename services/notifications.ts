/**
 * Notification Service
 * Real local + push notifications via expo-notifications on native;
 * falls back to the browser Notification API on web.
 *
 * Used by: the wearer's fall check, lab / personal reminders on the patient's
 * phone, push registration, and the action buttons on server pushes (V1 push
 * copy: HELP and appointment attendance). Medication, appointment, task,
 * monthly-review, band and care-team notices are SERVER pushes (the
 * notification outbox), not scheduled here.
 */
import { Platform } from 'react-native'
import Constants from 'expo-constants'
import * as Notifications from 'expo-notifications'
import * as Device from 'expo-device'
import { useSettingsStore } from '../stores/settingsStore'
import { supabase } from '../lib/supabase'
import { theme } from '../lib/theme'
import { t } from '../lib/i18n'

const isWeb = Platform.OS === 'web'

export interface PushNotificationState {
  expoPushToken: string | null
  notification: any | null
}

// Foreground behavior — show alerts/banners even when the app is open (native).
if (!isWeb) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  })
}

export interface LocalNotificationInput {
  title: string
  body: string
  data?: Record<string, any>
  /** Seconds from now, or a Date. Omit for immediate. */
  inSeconds?: number
  at?: Date
  categoryId?: string
  /** Safety notifications (the fall check) ignore the user's preferences. */
  safety?: boolean
  /**
   * A stable id, namespaced by feature ('dose:…', 'reminder:…', 'checkin:…').
   * Scheduling the same id again replaces the earlier one, and each feature
   * cancels only its own namespace (cancelByPrefix) — never everything.
   */
  identifier?: string
}

class NotificationService {
  private expoPushToken: string | null = null

  /** Request OS permission. Returns true if granted. */
  async requestPermissions(): Promise<boolean> {
    if (isWeb) {
      if (typeof Notification === 'undefined') return false
      if (Notification.permission === 'granted') return true
      const res = await Notification.requestPermission()
      return res === 'granted'
    }
    // Android 13+ shows the notification prompt only once the app has a channel, so it comes first.
    await this.setupAndroidChannel().catch(() => {})
    const { status: existing } = await Notifications.getPermissionsAsync()
    let status = existing
    if (existing !== 'granted') {
      const req = await Notifications.requestPermissionsAsync()
      status = req.status
    }
    return status === 'granted'
  }

  /** Register an Android channel so notifications show with correct importance. */
  async setupAndroidChannel(): Promise<void> {
    if (Platform.OS !== 'android') return
    await Notifications.setNotificationChannelAsync('default', {
      name: t('common.notifChannelName'),
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: theme.brand.tint,
    })
  }

  /** Register the device for push and return the Expo push token (native only). */
  async registerForPushNotifications(): Promise<string | null> {
    if (isWeb) {
      await this.requestPermissions()
      return null
    }
    if (!Device.isDevice) {
      console.log('[Notifications] Push requires a physical device')
      return null
    }
    const granted = await this.requestPermissions()
    if (!granted) return null

    try {
      const projectId =
        Constants?.expoConfig?.extra?.eas?.projectId ??
        (Constants as any)?.easConfig?.projectId
      const tokenResponse = await Notifications.getExpoPushTokenAsync(
        projectId ? { projectId } : undefined
      )
      this.expoPushToken = tokenResponse.data
      return this.expoPushToken
    } catch (e) {
      console.warn('[Notifications] Failed to get push token:', e)
      return null
    }
  }

  /** Persist the push token against the user's profile for server-side sends. */
  async savePushToken(userId: string, token: string): Promise<void> {
    try {
      await supabase.from('push_tokens').upsert(
        { profile_id: userId, token, platform: Platform.OS },
        { onConflict: 'token' }
      )
    } catch (e) {
      console.warn('[Notifications] Failed to save push token:', e)
    }
  }

  /** Register + persist in one call (use after login). */
  async registerAndSave(userId: string): Promise<string | null> {
    const token = await this.registerForPushNotifications()
    if (token) await this.savePushToken(userId, token)
    return token
  }

  /** Schedule or immediately present a local notification. */
  async notify(input: LocalNotificationInput): Promise<string | null> {
    const prefs = useSettingsStore.getState()
    if (!input.safety && !prefs.notifPush) return null
    if (isWeb) {
      const ok = await this.requestPermissions()
      if (!ok) return null
      try {
        // Browser notifications can't be reliably scheduled; present now.
        new Notification(input.title, { body: input.body })
      } catch {}
      return null
    }
    const trigger: Notifications.NotificationTriggerInput =
      input.at != null
        ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: input.at }
        : input.inSeconds != null
        ? { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: input.inSeconds }
        : null
    try {
      if (input.at != null && input.at.getTime() <= Date.now()) return null
      return await Notifications.scheduleNotificationAsync({
        ...(input.identifier ? { identifier: input.identifier } : {}),
        content: {
          title: input.title,
          body: input.body,
          data: input.data ?? {},
          categoryIdentifier: input.categoryId,
          sound: input.safety || prefs.notifSound,
        },
        trigger,
      })
    } catch (e) {
      console.warn('[Notifications] schedule failed:', e)
      return null
    }
  }

  /** Register the "Are you okay?" fall category with quick actions (native). */
  async setupFallCategory(): Promise<void> {
    if (isWeb) return
    try {
      await Notifications.setNotificationCategoryAsync('fall_check', [
        // Opens the app so the answer is always recorded — a background action
        // can be dropped when the app isn't running, and then the family is
        // alerted for a fall that didn't happen.
        { identifier: 'IM_OK', buttonTitle: t('common.imOkay'), options: { opensAppToForeground: true } },
        { identifier: 'NEED_HELP', buttonTitle: t('common.iNeedHelp'), options: { opensAppToForeground: true } },
      ])
    } catch (e) {
      console.warn('[Notifications] Failed to set fall category:', e)
    }
  }

  /**
   * Action buttons on server pushes (the server sets categoryId; ids in
   * supabase/functions/_shared/notificationCopy.ts NOTIFICATION_CATEGORY).
   * Each opens the app, so the answer is always recorded — a background
   * action can be dropped when the app isn't running.
   */
  async setupPushCategories(): Promise<void> {
    if (isWeb) return
    const open = { opensAppToForeground: true }
    try {
      await Notifications.setNotificationCategoryAsync('help_request', [
        { identifier: 'ACKNOWLEDGE', buttonTitle: t('notif.action.acknowledge'), options: open },
        { identifier: 'CALL', buttonTitle: t('notif.action.call'), options: open },
      ])
      await Notifications.setNotificationCategoryAsync('attendance', [
        { identifier: 'ATTENDED', buttonTitle: t('notif.action.attended'), options: open },
        // Yes / No only (V1 backend spec 4.3); a new date is added with "I've booked it".
        { identifier: 'MISSED', buttonTitle: t('notif.action.missed'), options: open },
      ])
    } catch (e) {
      console.warn('[Notifications] Failed to set push categories:', e)
    }
  }

  async cancelAllNotifications(): Promise<void> {
    if (isWeb) return
    try { await Notifications.cancelAllScheduledNotificationsAsync() } catch {}
  }

  /** Cancel every scheduled notification whose identifier starts with `prefix`. */
  async cancelByPrefix(prefix: string): Promise<void> {
    if (isWeb || !prefix) return
    try {
      const all = await Notifications.getAllScheduledNotificationsAsync()
      await Promise.all(all
        .filter((n) => n.identifier.startsWith(prefix))
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)))
    } catch {}
  }

  async cancelNotification(identifier: string): Promise<void> {
    if (isWeb || !identifier) return
    try { await Notifications.cancelScheduledNotificationAsync(identifier) } catch {}
  }

  async getBadgeCount(): Promise<number> {
    if (isWeb) return 0
    try { return await Notifications.getBadgeCountAsync() } catch { return 0 }
  }

  async setBadgeCount(count: number): Promise<void> {
    if (isWeb) return
    try { await Notifications.setBadgeCountAsync(count) } catch {}
  }

  addNotificationResponseListener(callback: (response: any) => void): { remove: () => void } {
    if (isWeb) return { remove: () => {} }
    const sub = Notifications.addNotificationResponseReceivedListener(callback)
    return { remove: () => sub.remove() }
  }

  /** The response that opened the app (e.g. a notification button pressed while it was closed). */
  async getLastResponse(): Promise<any | null> {
    if (isWeb) return null
    try { return await Notifications.getLastNotificationResponseAsync() } catch { return null }
  }

  addNotificationReceivedListener(callback: (notification: any) => void): { remove: () => void } {
    if (isWeb) return { remove: () => {} }
    const sub = Notifications.addNotificationReceivedListener(callback)
    return { remove: () => sub.remove() }
  }
}

export const notificationService = new NotificationService()
export default notificationService
