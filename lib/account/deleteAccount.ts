/**
 * Delete account (Google Play and App Store rule; docs/android-play-store.md item 6).
 *
 * The server does the deleting (edge function `delete-account`, migration
 * 20261208000000_delete_account): the person's files, their Individual record and its health
 * data, their links to the people they care for, then the login. This phone then forgets what
 * it kept for that account (band, queued readings, scheduled reminders) and signs out.
 */
import { supabase } from '../supabase'
import { isDemoEmail } from '../legal'
import { clearReadingQueue } from '../readingQueue'
import { cancelWakeAlarm } from '../sleep/alarm'
import { notificationService } from '../../services/notifications'
import { useSettingsStore } from '../../stores/settingsStore'

export type DeleteAccountResult = 'deleted' | 'demo' | 'failed'

/** Demo sign-ins ship in the app, so they can't be deleted (the server refuses them too). */
export const canDeleteAccount = (email: string | null | undefined) => !isDemoEmail(email)

/** Local notifications this app schedules, by namespace (CLAUDE.md, "Local notifications"). */
const LOCAL_PREFIXES = ['reminder:', 'vital:', 'glucose:', 'dose:', 'checkin:', 'sleep:']

export async function deleteMyAccount(): Promise<DeleteAccountResult> {
  try {
    const { data, error } = await supabase.functions.invoke('delete-account', { body: { confirm: true } })
    if (!error) return data?.ok === true ? 'deleted' : 'failed'
    const res = (error as { context?: Response }).context
    const body = res && typeof res.json === 'function' ? await res.json().catch(() => null) : null
    return body?.error === 'DEMO_ACCOUNT' ? 'demo' : 'failed'
  } catch (e) {
    console.warn('[deleteAccount] failed:', e instanceof Error ? e.message : e)
    return 'failed'
  }
}

/** What this phone kept for the deleted account. Never throws. */
export async function forgetDeletedAccount(): Promise<void> {
  useSettingsStore.getState().setPairedBand(null)
  await Promise.all([
    clearReadingQueue().catch(() => {}),
    cancelWakeAlarm().catch(() => {}),
    ...LOCAL_PREFIXES.map((p) => notificationService.cancelByPrefix(p).catch(() => {})),
  ])
}
