/**
 * Cross-platform message and confirmation helpers for the account area.
 *
 * `Alert.alert()` does nothing on web, so every message and confirmation in
 * Profile and onboarding goes through here: the native alert on iOS/Android,
 * window.alert / window.confirm on web.
 */
import { Alert, Platform } from 'react-native'
import { t } from '../i18n'

/** A short, calm message with one OK button. */
export function notify(title: string, message?: string): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.alert(message ? `${title}\n\n${message}` : title)
    return
  }
  Alert.alert(title, message, [{ text: t('acct.ok') }])
}

/** The kind "couldn't save" message every write failure ends in. */
export function notifySaveFailed(message: string = t('acct.saveFailedBody')): void {
  notify(t('acct.saveFailedTitle'), message)
}

/**
 * Ask before doing something. Resolves true when the person confirms.
 * `destructive` paints the confirm button red on iOS (sign out, forget).
 */
export function confirmAction(opts: {
  title: string
  message?: string
  confirmLabel: string
  cancelLabel?: string
  destructive?: boolean
}): Promise<boolean> {
  const { title, message, confirmLabel, cancelLabel = t('acct.cancel'), destructive } = opts
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return Promise.resolve(false)
    return Promise.resolve(window.confirm(message ? `${title}\n\n${message}` : title))
  }
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    )
  })
}
