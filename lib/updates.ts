/**
 * OTA / auto-update via expo-updates. Checks for a published JS update and
 * applies it (reloads). No-ops in Expo Go / web / dev where updates are disabled.
 */
import * as Updates from 'expo-updates'
import { t } from './i18n'

export interface UpdateResult { status: 'updated' | 'current' | 'unavailable' | 'error'; message: string }

export async function checkForUpdate(apply = true): Promise<UpdateResult> {
  try {
    if (!Updates.isEnabled) return { status: 'unavailable', message: t('common.updatesViaStore') }
    const res = await Updates.checkForUpdateAsync()
    if (!res.isAvailable) return { status: 'current', message: t('common.onLatestVersion') }
    await Updates.fetchUpdateAsync()
    if (apply) {
      await Updates.reloadAsync() // restarts into the new version
      return { status: 'updated', message: t('common.updating') }
    }
    return { status: 'updated', message: t('common.updateDownloaded') }
  } catch (e) {
    // Builds shipped through TestFlight / the App Store have no over-the-air
    // channel; the server then answers "channel-name required". That isn't a
    // failure the person can act on, so explain where updates come from.
    const msg = e instanceof Error ? e.message : ''
    if (/channel|runtime-version|missing-headers|400/i.test(msg)) {
      return { status: 'unavailable', message: t('common.updatesViaStore') }
    }
    // Never show a raw technical error.
    return { status: 'error', message: t('common.updateCheckFailed') }
  }
}

/** Silent background check on launch. */
export async function checkForUpdateSilently(): Promise<void> {
  try {
    if (!Updates.isEnabled) return
    const res = await Updates.checkForUpdateAsync()
    if (res.isAvailable) { await Updates.fetchUpdateAsync(); await Updates.reloadAsync() }
  } catch { /* ignore */ }
}
